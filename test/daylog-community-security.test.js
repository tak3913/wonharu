import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';

const actor = n => 'aaaaaaaa-0000-4000-a000-' + String(n).padStart(12, '0');
const a = actor(1), b = actor(2), c = actor(3), course = actor(11), voyage = actor(21), quitter = actor(25);
const courseData = {
  title: '보상 검증 항로', description: '두 지역을 걷는 항로', region: 'seongsu', themes: ['date'], tags: [],
  cover: a + '/' + course + '/' + actor(41) + '.webp', images: [],
  stops: ['서울특별시 성동구 서울숲길', '서울 마포구 와우산로'].map((address, index) =>
    ({ name: '목적지 ' + index, kind: '산책', address, stayMinutes: 15, images: [] })),
};

test('Phase 4 보상·스탬프는 재시도와 포기 항해에 중복 지급되지 않고 댓글은 길이·빈도 제한을 지킨다', async () => {
  const db = await isolatedDatabase({ community: true });
  const role = (type, uid = '') => db.exec(`reset role;set request.jwt.claim.sub='${uid}';set role ${type};`);
  const user = uid => role('authenticated', uid);
  const call = async (name, args = []) => {
    const values = args.map((_, i) => '$' + (i + 1));
    if (name === 'visit_save') values[1] += '::smallint';
    return (await db.query('select public.daylog_' + name + '(' + values.join(',') + ') as result', args)).rows[0]?.result;
  };
  const count = async (sql, args) => { await db.exec('reset role'); return Number((await db.query(sql, args)).rows[0].n); };
  const visit = (id, position, state, write) => call('visit_save', [id, position, 0, write, state, '', false, null, null, null]);
  try {
    await db.query('insert into auth.users values($1)', [c]);
    await user(a);
    await db.query("insert into storage.objects values('daylog-course-images',$1)", [courseData.cover]);
    await call('save_course', [course, 0, JSON.stringify(courseData), true]);

    // A voyage that is abandoned after a visit must not award a stamp or completion.
    await user(b);
    await call('voyage_start', [quitter, course, null]);
    await visit(quitter, 1, 'visited', actor(101));
    await call('voyage_status', [quitter, 0, actor(102), 'abandoned']);
    let account = await call('community_account');
    assert.equal(account.stamps.filter(item => item.acquiredAt).length, 0);
    assert.equal(account.achievements.find(item => item.id === 'first').acquiredAt ?? null, null);

    await call('voyage_start', [voyage, course, null]);
    await visit(voyage, 1, 'visited', actor(103));
    await visit(voyage, 2, 'visited', actor(104));
    await call('voyage_status', [voyage, 0, actor(105), 'completed']);
    // A retried completion request with the same write ID returns the same voyage.
    await call('voyage_status', [voyage, 0, actor(105), 'completed']);
    await call('journal_save', [voyage, 0, actor(106), '보상 검증 일지', '', null, true]);

    // Re-evaluation from service paths and repeated reads must not create a second grant.
    await db.exec('reset role');
    await db.query('select public.daylog_award($1)', [b]);
    await db.query('select public.daylog_award($1)', [b]);
    await user(b);
    await call('community_account');
    await call('profile_save', ['물결', '', true, true]);
    await call('profile_save', ['물결', '', true, true]);
    assert.equal(await count("select count(*) n from public.user_achievements where user_id=$1 and achievement_id='first'", [b]), 1);
    assert.equal(await count("select count(*) n from public.user_boat_items where user_id=$1 and item_id='classic'", [b]), 1);
    assert.equal(await count('select count(*) n from public.user_region_stamps where user_id=$1', [b]), 2);
    assert.equal(await count("select count(*) n from public.notifications where recipient=$1 and kind='achievement'", [b]), 1);
    assert.equal(await count("select count(*) n from public.notifications where recipient=$1 and kind='stamp'", [b]), 2);
    assert.equal(await count("select count(*) n from public.notifications where recipient=$1 and kind='course_full'", [a]), 1);

    // Clients cannot write reward tables directly or equip items they have not earned.
    await user(b);
    await assert.rejects(db.query("insert into public.user_boat_items values($1,'golden',now(),'forged')", [b]), { code: '42501' });
    await assert.rejects(db.query("insert into public.user_achievements values($1,'master',now())", [b]), { code: '42501' });
    await assert.rejects(call('equipment_save', ['위조', JSON.stringify({ preset: 'classic', hull: 'hull-long' })]), { code: '22023' });
    await assert.rejects(call('equipment_save', ['위조', JSON.stringify({ preset: 'classic', unknown: 'x' })]), { code: '22023' });

    await user(c);
    await assert.rejects(call('journal_comment', [voyage, actor(201), 'create', '가'.repeat(501)]), { code: '22023' });
    await assert.rejects(call('journal_comment', [voyage, actor(202), 'create', '   ']), { code: '22023' });
    for (let i = 0; i < 12; i++) assert.equal(await call('journal_comment', [voyage, actor(300 + i), 'create', '좋은 항로 ' + i]), true);
    await assert.rejects(call('journal_comment', [voyage, actor(400), 'create', '빈도 초과']), { code: 'PT429' });
    // Each new comment produces one notice; duplicates of the same event are merged.
    assert.equal(await count("select count(*) n from public.notifications where recipient=$1 and kind='comment'", [b]), 12);

    // The account photo limit (default 100 photos / 100 MiB) is read from settings.
    assert.equal(await count("select value n from public.daylog_settings where key='voyage_photo_count'"), 100);
    assert.equal(await count("select value n from public.daylog_settings where key='voyage_photo_bytes'"), 104857600);
    await user(b);
    const next = actor(26);
    await call('voyage_start', [next, course, null]);
    await role('service_role');
    const reserve = photo => db.query('select public.daylog_voyage_photo_reserve($1,$2,1::smallint,$3,50,$4) as result', [b, next, photo, 'b'.repeat(64)]);
    await reserve(actor(501));
    await db.exec('reset role');
    await db.query("update public.daylog_settings set value=1 where key='voyage_photo_count'");
    await role('service_role');
    await assert.rejects(reserve(actor(502)), { code: '22023' });
    await role('authenticated', b);
    await assert.rejects(db.query('select * from public.daylog_settings'), { code: '42501' });
  } finally { await db.close(); }
});

test('브라우저로 제공되는 파일에 서비스 역할 키 이름이나 비밀 값이 포함되지 않는다', async () => {
  const root = new URL('../public/js/', import.meta.url);
  const files = [...(await readdir(root)).filter(name => name.endsWith('.js')).map(name => new URL(name, root)),
    ...(await readdir(new URL('daylog/', root))).map(name => new URL('daylog/' + name, root))];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|sb_secret_[A-Za-z0-9]{8}/, file.pathname);
  }
});
