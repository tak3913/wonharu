import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createAdminEventsService, validateEventEdit, validateNewEvent, validateVenueEdit } from '../lib/admin-events.js';

test('공연장 검증은 공식 지역 코드와 확인된 좌표를 요구한다', () => {
  const current = { address: '서울특별시 종로구 성균관로 15', latitude: 37.6, longitude: 127, region_status: 'verified' };
  const patch = validateVenueEdit(current, {
    name: '공연장', address: current.address, latitude: '37.6', longitude: '127',
    confirmRegion: true, confirmLocation: true, locationChecked: true,
  });
  assert.equal(patch.sigungu_code, '1111000000');
  assert.equal(patch.location_status, 'verified');
  assert.equal(patch.address_source, '관리자 직접 확인');
  const moved = validateVenueEdit(current, { name: '공연장', address: '경기도 수원시 영통구 대학로 1', latitude: '37.6', longitude: '127' });
  assert.equal(moved.region_status, 'unverified');
  assert.equal(moved.sigungu_code, null);
  assert.equal(moved.address_source, '관리자 직접 입력');
  assert.throws(() => validateVenueEdit(current, { name: '공연장', address: '주소 미확인', latitude: '', longitude: '', confirmRegion: true }), /공식 지역/);
  assert.throws(() => validateVenueEdit(current, { name: '공연장', address: current.address, latitude: '', longitude: '', confirmLocation: true, locationChecked: true }), /좌표/);
});

test('관리자가 아닌 세션은 관리자 목록 요청을 시작하지 않는다', async () => {
  let fromCalled = false;
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'user' } }, error: null }) },
    rpc: async () => ({ data: false, error: null }), from: () => { fromCalled = true; throw new Error('unexpected'); } };
  const service = createAdminEventsService(client);
  assert.deepEqual(await service.access(), { user: { id: 'user' }, admin: false });
  await assert.rejects(service.listEvents(), /관리자 권한/);
  assert.equal(fromCalled, false);
  assert.equal(validateEventEdit({ title: '공연', start_date: '2026-11-14', end_date: '2026-11-14', operation_status: 'scheduled' }).title, '공연');
});

test('감사 SQL은 임시 DB에서 게시·취소·원본 검토를 기록하고 일반 역할의 접근을 차단한다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.role() returns text language sql stable as $$ select current_user::text $$;
      create role anon; create role authenticated; create role service_role bypassrls;
      grant usage on schema auth to anon, authenticated, service_role;`);
    for (const name of ['20261109_seoul_events.sql', '20261110_metropolitan_events.sql',
      '20261110_performance_category_draft.sql', '20261110_kopis_ingestion_rpc.sql']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    const preflight = await db.query(await readFile(new URL('../supabase/preflight_phase4b.sql', import.meta.url), 'utf8'));
    assert.ok(Object.entries(preflight.rows[0]).every(([key, value]) => !key.endsWith('_count') || Number(value) === 0));
    assert.ok(Object.entries(preflight.rows[0]).every(([key, value]) => !key.endsWith('_count') && value === true || key.endsWith('_count')));
    await db.exec(await readFile(new URL('../supabase/migrations/20261111_event_admin_audit_draft.sql', import.meta.url), 'utf8'));
    const postflight = await db.query(await readFile(new URL('../supabase/postflight_phase4b.sql', import.meta.url), 'utf8'));
    assert.ok(Object.values(postflight.rows[0]).every(value => value === true));
    await db.exec(`insert into public.venues(name,address,district,latitude,longitude,location_status,
      sido_code,sido_name,sigungu_code,sigungu_name,district_code,district_name,address_source,region_status)
      values ('공연장','서울특별시 종로구 성균관로 15','종로구',37.6,127,'unverified',
        '1100000000','서울특별시','1111000000','종로구','1111000000','종로구','검증','verified');
      insert into public.events(title,category,publication_status,venue_id,start_date,end_date,details)
      select '공연','performance','draft',id,'2026-11-14','2026-11-14','{"performance_form":"unknown"}'::jsonb from public.venues;`);
    await assert.rejects(db.exec(`update public.events set publication_status='published'`), /verified metropolitan venue/);
    await db.exec(`insert into public.venues(name,address,district,location_status,sido_code,sido_name,
      sigungu_code,sigungu_name,district_code,district_name,address_source,region_status)
      values ('좌표 없음','서울특별시 종로구 대학로 1','종로구','unverified','1100000000','서울특별시',
        '1111000000','종로구','1111000000','종로구','검증','verified');`);
    await assert.rejects(db.exec(`update public.venues set location_status='verified' where name='좌표 없음'`), /venues_verified_coordinates_check/);
    await db.exec(`update public.venues set location_status='verified' where name='공연장';
      update public.events set publication_status='published';
      update public.events set publication_status='draft';
      insert into public.event_sources(event_id,provider,external_id,last_collected_at,needs_review)
        select id,'kopis','PF123456',now(),true from public.events;
      update public.event_sources set needs_review=false;`);
    const actions = await db.query('select action from public.event_admin_actions order by created_at,id');
    assert.deepEqual(actions.rows.map(row => row.action).sort(), ['publish', 'source_review', 'unpublish']);
    const before = await db.query('select title from public.events');
    await db.exec('set role authenticated');
    const updated = await db.query(`update public.events set title='무단 수정' returning id`);
    assert.equal(updated.rows.length, 0);
    const hidden = await db.query('select id from public.event_admin_actions');
    assert.equal(hidden.rows.length, 0);
    await db.exec('reset role');
    const after = await db.query('select title from public.events');
    assert.deepEqual(after.rows, before.rows);
    await db.exec('set role anon');
    await assert.rejects(db.query('select id from public.event_admin_actions'), /permission denied/);
    await db.exec(`reset role;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users(id,email) values
        ('11111111-1111-4111-8111-111111111111','tak3913@gmail.com'),
        ('22222222-2222-4222-8222-222222222222','ordinary@example.test');
      select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
      set role authenticated;`);
    assert.equal((await db.query('select public.is_seoul_event_admin() as admin')).rows[0].admin, false);
    await db.exec(`reset role; insert into public.event_admins(user_id) values ('11111111-1111-4111-8111-111111111111'); set role authenticated;`);
    assert.equal((await db.query('select public.is_seoul_event_admin() as admin')).rows[0].admin, true);
    assert.equal((await db.query('select id from public.events')).rows.length, 1);
    await db.exec(`select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false)`);
    assert.equal((await db.query('select public.is_seoul_event_admin() as admin')).rows[0].admin, false);
    assert.equal((await db.query('select id from public.events')).rows.length, 0);

  } finally { await db.close(); }
});

const newEventInput = {
  title: ' 광교 호수공원 플리마켓 ', category: 'flea_market', start_date: '2026-11-21', end_date: '2026-11-22',
  description: '수원시 공지에서 확인한 주말 플리마켓입니다.', poster_url: '', operation_status: '',
  details: { performance_form: 'outdoor', official_url: 'https://example.org/notice', source_name: '수원시 공지', schedule_text: '11:00~17:00' },
  venue: { name: '광교호수공원', address: '경기도 수원시 영통구 광교호수로 57', latitude: '', longitude: '' },
};

test('직접 등록은 항상 초안·미검증 장소로 만들고 카테고리·기간·출처·링크를 검증한다', () => {
  const { event, venue, venueId } = validateNewEvent(newEventInput);
  assert.equal(event.publication_status, 'draft');
  assert.equal(event.category, 'flea_market');
  assert.equal(event.title, '광교 호수공원 플리마켓');
  assert.equal(event.operation_status, 'unknown');
  assert.equal(event.poster_url, null);
  assert.equal(event.details.official_url, 'https://example.org/notice');
  assert.deepEqual(venue, { name: '광교호수공원', address: '경기도 수원시 영통구 광교호수로 57', latitude: null, longitude: null,
    region_status: 'unverified', location_status: 'unverified', address_source: '관리자 직접 입력' });
  assert.equal(venueId, null);
  assert.equal(validateNewEvent({ ...newEventInput, venue: undefined, venue_id: '22222222-2222-4222-8222-222222222222' }).venue, null);
  assert.throws(() => validateNewEvent({ ...newEventInput, category: '' }), /카테고리/);
  assert.throws(() => validateNewEvent({ ...newEventInput, category: 'exhibition' }), /카테고리/);
  assert.throws(() => validateNewEvent({ ...newEventInput, end_date: '' }), /시작일과 종료일/);
  assert.throws(() => validateNewEvent({ ...newEventInput, end_date: '2026-11-20' }), /기간/);
  assert.throws(() => validateNewEvent({ ...newEventInput, details: { performance_form: 'unknown' } }), /출처/);
  assert.throws(() => validateNewEvent({ ...newEventInput, details: { ...newEventInput.details, official_url: 'javascript:alert(1)' } }), /http/);
  assert.throws(() => validateNewEvent({ ...newEventInput, poster_url: 'ftp://example.org/a.jpg' }), /http/);
  assert.throws(() => validateNewEvent({ ...newEventInput, venue: { name: '', address: '' } }), /주소/);
  assert.throws(() => validateNewEvent({ ...newEventInput, venue_id: 'not-uuid' }), /장소/);
  assert.equal(Object.hasOwn(validateEventEdit({ title: '공연', operation_status: 'unknown' }), 'category'), false, '카테고리를 보내지 않은 수정은 기존 값을 유지');
});

function recordingClient({ admin = true, duplicate = false, failEvent = false } = {}) {
  const calls = [];
  const builder = table => {
    const chain = { table, op: 'select' };
    const result = () => {
      if (chain.op === 'insert' && table === 'venues') return { data: { id: 'venue-new' }, error: null };
      if (chain.op === 'insert' && table === 'events') return failEvent ? { data: null, error: { message: 'check violation' } } : { data: { id: 'event-new', ...chain.payload }, error: null };
      if (chain.op === 'delete') return { data: null, error: null };
      if (table === 'events') return { data: duplicate ? [{ id: 'old' }] : [], error: null };
      return { data: [], error: null };
    };
    for (const name of ['select', 'eq', 'limit', 'ilike', 'order']) chain[name] = (...args) => { calls.push([table, name, ...args]); return chain; };
    chain.insert = payload => { calls.push([table, 'insert', payload]); chain.op = 'insert'; chain.payload = payload; return chain; };
    chain.delete = () => { calls.push([table, 'delete']); chain.op = 'delete'; return chain; };
    chain.single = async () => result();
    chain.then = (resolve, reject) => Promise.resolve(result()).then(resolve, reject);
    return chain;
  };
  return { calls, auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) },
    rpc: async () => ({ data: admin, error: null }), from: builder };
}

test('직접 등록 서비스는 중복을 막고 새 장소 후 초안 행사를 저장하며 실패 시 방금 만든 장소만 정리한다', async () => {
  const client = recordingClient();
  const created = await createAdminEventsService(client).createEvent(newEventInput);
  assert.equal(created.id, 'event-new');
  const inserts = client.calls.filter(call => call[1] === 'insert');
  assert.deepEqual(inserts.map(call => call[0]), ['venues', 'events']);
  assert.equal(inserts[1][2].publication_status, 'draft');
  assert.equal(inserts[1][2].venue_id, 'venue-new');
  assert.ok(client.calls.some(call => call[0] === 'events' && call[1] === 'eq' && call[2] === 'title' && call[3] === '광교 호수공원 플리마켓'));

  await assert.rejects(createAdminEventsService(recordingClient({ duplicate: true })).createEvent(newEventInput), /이미 있습니다/);
  const failing = recordingClient({ failEvent: true });
  await assert.rejects(createAdminEventsService(failing).createEvent(newEventInput), /행사를 등록하지 못했습니다/);
  assert.ok(failing.calls.some(call => call[0] === 'venues' && call[1] === 'delete'));
  const existing = recordingClient({ failEvent: true });
  await assert.rejects(createAdminEventsService(existing).createEvent({ ...newEventInput, venue: undefined, venue_id: '22222222-2222-4222-8222-222222222222' }));
  assert.ok(!existing.calls.some(call => call[1] === 'delete'), '기존 장소는 지우지 않는다');
  const blocked = recordingClient({ admin: false });
  await assert.rejects(createAdminEventsService(blocked).createEvent(newEventInput), /관리자 권한/);
  assert.equal(blocked.calls.length, 0);
  const search = recordingClient();
  await createAdminEventsService(search).findVenues('100%_공원');
  assert.ok(search.calls.some(call => call[1] === 'ilike' && call[3] === '%100\\%\\_공원%'));
});

test('직접 등록 데이터는 임시 DB 제약·RLS를 통과하고 관리자만 저장하며 익명에게는 숨겨진다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.role() returns text language sql stable as $$ select current_user::text $$;
      create role anon; create role authenticated; create role service_role bypassrls;
      grant usage on schema auth to anon, authenticated, service_role;`);
    for (const name of ['20261109_seoul_events.sql', '20261110_metropolitan_events.sql', '20261110_performance_category_draft.sql']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    await db.exec(`insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','admin@example.test');
      insert into public.event_admins(user_id) values ('11111111-1111-4111-8111-111111111111');
      grant usage on schema public to anon, authenticated;`);
    const { event, venue } = validateNewEvent(newEventInput);
    const performance = validateNewEvent({ ...newEventInput, title: '거리 공연', category: 'performance', details: { source_name: '공지' } }).event;
    const insert = async () => {
      const v = await db.query(`insert into public.venues select * from jsonb_populate_record(null::public.venues, $1::jsonb || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'updated_at', now())) returning id`, [JSON.stringify(venue)]);
      for (const item of [event, performance]) {
        await db.query(`insert into public.events select * from jsonb_populate_record(null::public.events, $1::jsonb || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'updated_at', now(), 'venue_id', $2::uuid))`, [JSON.stringify(item), v.rows[0].id]);
      }
    };
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);`);
    await assert.rejects(insert(), /row-level security/, '비관리자는 등록 불가');
    await db.exec(`select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);`);
    await insert();
    const rows = await db.query(`select title, category, publication_status, details->>'performance_form' as form from public.events order by title`);
    assert.deepEqual(rows.rows, [{ title: '거리 공연', category: 'performance', publication_status: 'draft', form: 'unknown' },
      { title: '광교 호수공원 플리마켓', category: 'flea_market', publication_status: 'draft', form: 'outdoor' }]);
    await db.exec(`reset role; set role anon; select set_config('request.jwt.claim.sub','',false);`);
    assert.equal((await db.query('select id from public.events')).rows.length, 0, '초안은 익명에게 보이지 않는다');
    assert.equal((await db.query('select id from public.venues')).rows.length, 0);
  } finally { await db.close(); }
});
