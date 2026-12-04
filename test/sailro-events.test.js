import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const dir = await mkdtemp(path.join(tmpdir(), 'sailro-events-'));
process.env.SAILRO_EVENTS_FILE = path.join(dir, 'events.ndjson');
process.env.SAILRO_EVENTS_SINK = 'file';
const { funnel, normalizeEvent } = await import('../lib/sailro-events.js');
const anon = '0f8fad5b-d9cb-469f-a165-70867728950e';

test('행동 기록은 허용한 이벤트·속성만 남기고 개인 식별 정보는 버린다', () => {
  const row = normalizeEvent({ name: 'shared_link_open', anonId: anon, props: { courseId: 'seongsu-day', shareId: 'abc12345', loggedIn: false, email: 'a@b.c', ip: '1.2.3.4' } });
  assert.deepEqual(row, { anon_id: anon, name: 'shared_link_open', course_id: 'seongsu-day', event_id: null, share_id: 'abc12345', props: { loggedIn: false } });
  assert.equal(normalizeEvent({ name: 'drop_table', anonId: anon, props: { courseId: 'x' } }), null);
  assert.equal(normalizeEvent({ name: 'course_view', anonId: 'bad id!', props: { courseId: 'x' } }), null);
  assert.equal(normalizeEvent({ name: 'course_view', anonId: anon, props: {} }), null, '코스 이벤트에는 courseId가 필요하다');
  assert.equal(normalizeEvent({ name: 'event_view', anonId: anon, props: { eventId: 'db:11111111-1111-4111-8111-111111111111', neighborhood: 'seongsu' } }).event_id, 'db:11111111-1111-4111-8111-111111111111');
});

test('흐름을 한 번 따라가면 이벤트가 순서대로 기록되고, 코스별 퍼널로 집계된다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  const send = (name, props) => fetch(`http://127.0.0.1:${server.address().port}/api/sailro/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, anonId: anon, props }) });
  const friend = '1c3e5a7b-0000-4000-8000-000000000002';
  try {
    const flow = [
      ['event_view', { eventId: 'db:11111111-1111-4111-8111-111111111111', neighborhood: 'seongsu' }],
      ['course_view', { courseId: 'c1', source: 'event' }], ['course_save_dated', { courseId: 'c1', date: '2026-12-05' }],
      ['course_share_copy', { courseId: 'c1', shareId: 'sh123456' }],
    ];
    for (const [name, props] of flow) assert.equal((await send(name, props)).status, 204, name);
    assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/sailro/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'shared_link_open', anonId: friend, props: { courseId: 'c1', shareId: 'sh123456', loggedIn: false } }) })).status, 204);
    for (const [name, props] of [['trip_start', { courseId: 'c1', flow: 'voyage' }], ['stop_check', { courseId: 'c1', stopOrder: 1, flow: 'voyage' }], ['trip_complete', { courseId: 'c1', visited: 1, total: 3 }], ['visit_survey', { courseId: 'c1', answer: 'partial', memo: '카페가 쉬었어요', plannedDate: '2026-12-05' }], ['journal_publish', { courseId: 'c1', flow: 'voyage' }]]) assert.equal((await send(name, props)).status, 204, name);
    assert.equal((await send('nope', {})).status, 400);
    const rows = (await readFile(process.env.SAILRO_EVENTS_FILE, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(rows.map(row => row.name), ['event_view', 'course_view', 'course_save_dated', 'course_share_copy', 'shared_link_open', 'trip_start', 'stop_check', 'trip_complete', 'visit_survey', 'journal_publish']);
    assert.deepEqual(rows.at(-1).props, { flow: 'voyage' });
    assert.deepEqual(funnel(rows), [{ course_id: 'c1', viewed: 1, saved_with_date: 1, shared: 1, share_links: 1, shared_link_opened: 1, trip_started: 1, trip_completed: 1, surveyed: 1, photo_visitors: 1, journals_published: 1 }]);
  } finally { server.close(); }
});

test('DB 마이그레이션은 RLS를 켜고 브라우저 키 권한을 막으며, 퍼널 뷰를 만든다(미적용 파일)', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261210_sailro_events.sql', import.meta.url), 'utf8');
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.sailro_events from public, anon, authenticated/);
  assert.match(sql, /create or replace view public\.sailro_course_funnel/);
  assert.ok(!/\b(ip|ip_address|email|user_id|latitude|longitude)\b/i.test(sql.replace(/--.*$/gm, '')), '개인 식별 열이 없다');
});

test('일지 공개 마이그레이션은 기존 퍼널 행과 권한을 유지한다', async () => {
  const database = await PGlite.create();
  try {
    await database.exec('create role anon; create role authenticated;');
    const migration = filename => readFile(new URL('../supabase/migrations/' + filename, import.meta.url), 'utf8');
    await database.exec(await migration('20261210_sailro_events.sql'));
    await database.exec(await migration('20261211_sailro_events_insert.sql'));
    await database.exec(`set role anon;
      insert into public.sailro_events(anon_id,name,course_id) values ('test-anon-id','trip_start','course-one');
      reset role;`);
    await database.exec(await migration('20261212_sailro_voyage_events.sql'));
    await database.exec(`set role anon;
      insert into public.sailro_events(anon_id,name,course_id,props)
      values ('test-anon-id','journal_publish','course-one','{"flow":"voyage"}'),
        ('test-anon-id','stop_check','course-one','{"flow":"voyage","stopOrder":1}'),
        ('other-test-anon','stop_check','course-one','{"stopOrder":1}');
      reset role;`);
    assert.deepEqual((await database.query('select trip_started, journals_published, photo_visitors from public.sailro_course_funnel')).rows,
      [{ trip_started: 1, journals_published: 1, photo_visitors: 1 }]);
    await database.exec('set role anon;');
    await assert.rejects(database.query('select * from public.sailro_events'), { code: '42501' });
  } finally { await database.close(); }
});
