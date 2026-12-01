import assert from 'node:assert/strict';
import test from 'node:test';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';

const actor = n => 'aaaaaaaa-0000-4000-a000-' + String(n).padStart(12, '0');
const admin = actor(1), b = actor(2), c = actor(3), d = actor(4);
const used = actor(11), unused = actor(12), voyage = actor(21);
const course = (owner, id, title) => ({
  title, description: '운영 검증 코스', region: 'seongsu', themes: ['date'], tags: [],
  cover: owner + '/' + id + '/' + actor(40 + Number(id.slice(-2))) + '.webp', images: [],
  stops: ['서울특별시 성동구 서울숲길', '서울 성동구 연무장길'].map((address, index) => ({ name: '장소 ' + index, kind: '산책', address, stayMinutes: 20, images: [] })),
});

test('Phase 5 운영 기능은 관리자 권한·공식 추천·테스트 계정·이용 제한·추천 장소·감사 기록·계정 삭제를 강제한다', async () => {
  const db = await isolatedDatabase({ operations: true });
  const role = (type, uid = '') => db.exec(`reset role;set request.jwt.claim.sub='${uid}';set role ${type};`);
  const as = uid => role('authenticated', uid);
  const call = async (name, args = [], casts = {}) => {
    const values = args.map((_, i) => '$' + (i + 1) + (casts[i] || ''));
    return (await db.query('select public.daylog_' + name + '(' + values.join(',') + ') as result', args)).rows[0]?.result;
  };
  const rows = async (name, args = []) => (await db.query('select public.daylog_' + name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as result', args)).rows.map(row => row.result);
  const sql = async (text, args) => { await db.exec('reset role'); return (await db.query(text, args)).rows; };
  const publish = async (owner, id, title) => {
    await as(owner);
    const data = course(owner, id, title);
    await db.query("insert into storage.objects values('daylog-course-images',$1)", [data.cover]);
    return call('save_course', [id, 0, JSON.stringify(data), true]);
  };
  try {
    await sql('insert into auth.users values($1),($2)', [c, d]);
    await publish(admin, used, '공식 후보 코스');
    await publish(b, unused, '테스트 계정 코스');
    const slugs = Object.fromEntries((await sql('select id,slug from public.courses')).map(row => [row.id, row.slug]));

    // Non-admins cannot reach admin functions.
    await as(c);
    for (const [name, args] of [['admin_overview', []], ['admin_users', [null, 0]], ['admin_courses', ['public', 0]], ['admin_actions_list', [0]], ['storage_orphans', [168]]])
      await assert.rejects(rows(name, args), { code: '42501' });
    await assert.rejects(call('admin_course_update', [used, JSON.stringify({ official: true, featured: true })]), { code: '42501' });

    // Official recommendation requires a check date and sources; featured requires official.
    await as(admin);
    await assert.rejects(call('admin_course_update', [used, JSON.stringify({ official: true, featured: false })]), { code: '22023' });
    await assert.rejects(call('admin_course_update', [used, JSON.stringify({ official: false, featured: true, checkedOn: '2026-12-01', sources: 'x' })]), { code: '22023' });
    assert.equal(await call('admin_course_update', [used, JSON.stringify({ official: true, featured: true, priority: 10, startsOn: '2026-01-01', endsOn: '2099-12-31', checkedOn: '2026-12-01', sources: '공식 홈페이지 확인' })]), true);
    const overview = await call('admin_overview');
    assert.equal(overview.official, 1);
    assert.equal(overview.featuredNow, 1);

    // Test accounts are hidden from listings and popularity but stay reachable by URL.
    assert.equal(await call('admin_user_flag', [b, true, null, '운영 검증 계정'], { 2: '::timestamptz' }), true);
    await as(c);
    const listed = await rows('public_courses', [null]);
    assert.deepEqual(listed.map(item => item.slug), [slugs[used]]);
    assert.equal(listed[0].official, true);
    assert.equal(listed[0].featured, true);
    assert.equal(listed[0].contentSources, '공식 홈페이지 확인');
    assert.equal((await rows('public_courses', [slugs[unused]])).length, 1);
    await as(b);
    await call('react', [slugs[used], 'like', true]);
    await as(c);
    assert.equal((await rows('public_courses', [slugs[used]]))[0].likes, 0);

    // B (test account) completes the official course and publishes a journal: not in the feed.
    await as(b);
    await call('voyage_start', [voyage, used, null]);
    for (const position of [1, 2]) await call('visit_save', [voyage, position, 0, actor(100 + position), 'visited', '', false, null, null, null], { 1: '::smallint' });
    await call('voyage_status', [voyage, 0, actor(110), 'completed']);
    await call('journal_save', [voyage, 0, actor(111), '테스트 일지', '', null, true]);
    await role('anon');
    assert.equal((await rows('community_feed', ['latest', null, null, 0])).length, 0);
    assert.ok(await call('public_journal', [voyage]));

    // Restrictions block public writes with PT403 and are audited.
    await as(admin);
    await assert.rejects(call('admin_user_flag', [admin, false, '2099-01-01', '자기 제한'], { 2: '::timestamptz' }), { code: '22023' });
    assert.equal(await call('admin_user_flag', [c, false, '2099-01-01T00:00:00Z', '반복 신고'], { 2: '::timestamptz' }), true);
    await sql("insert into storage.objects values('daylog-course-images',$1)", [course(c, actor(13)).cover]);
    await as(c);
    await assert.rejects(call('journal_react', [voyage, 'like', true]), { code: 'PT403' });
    await assert.rejects(call('react', [slugs[used], 'like', true]), { code: 'PT403' });
    await assert.rejects(call('save_course', [actor(13), 0, JSON.stringify(course(c, actor(13), '제한 중 공개')), true]), { code: 'PT403' });
    await as(admin);
    assert.equal(await call('admin_user_flag', [c, false, null, ''], { 2: '::timestamptz' }), true);
    await as(c);
    assert.equal((await call('journal_react', [voyage, 'like', true])).likes, 1);

    // Spots: drafts, ended and closed spots stay hidden; neighborhood and district both match.
    await as(admin);
    const spot = (id, data) => call('admin_spot_save', [id, JSON.stringify({ region: 'seongsu', category: 'walk', name: '서울숲', address: '서울특별시 성동구 뚝섬로 273', source: 'manual', verifiedOn: '2026-12-01', status: 'published', ...data })]);
    await spot(actor(201), {});
    await spot(actor(202), { name: '종료 행사', category: 'exhibition', endsOn: '2020-01-01' });
    await spot(actor(203), { name: '초안', status: 'draft' });
    await spot(actor(204), { name: '폐업', status: 'closed' });
    await assert.rejects(spot(actor(205), { image: 'https://example.com/a.jpg' }), { code: '22023' });
    await assert.rejects(spot(actor(206), { source: 'kakao' }), { code: '22023' });
    await role('anon');
    assert.deepEqual((await rows('spots_public', ['seongsu', null, 8])).map(item => item.name), ['서울숲']);
    assert.deepEqual((await rows('spots_public', ['1120000000', 'walk', 8])).map(item => item.name), ['서울숲']);
    await assert.rejects(call('spot_save', [actor(201), true]), { code: '42501' });
    await as(c);
    assert.equal(await call('spot_save', [actor(201), true]), true);
    assert.equal((await rows('spots_public', ['seongsu', null, 8]))[0].saved, true);
    await assert.rejects(call('spot_save', [actor(203), true]), { code: 'P0002' });

    // Notices respect the publication window.
    await as(admin);
    await call('admin_notice_save', [actor(301), JSON.stringify({ title: '서비스 점검', body: '점검 안내', published: true })]);
    await call('admin_notice_save', [actor(302), JSON.stringify({ title: '예정 공지', body: '아직', published: true, startsOn: '2099-01-01' })]);
    await role('anon');
    assert.deepEqual((await rows('notices_public')).map(item => item.title), ['서비스 점검']);

    // Settings stay within bounds; every admin change is in the audit log.
    await as(admin);
    await assert.rejects(call('admin_setting_save', ['voyage_photo_count', 1], { 1: '::bigint' }), { code: '22023' });
    assert.equal(await call('admin_setting_save', ['voyage_photo_count', 120], { 1: '::bigint' }), true);
    const actions = (await rows('admin_actions_list', [0])).map(item => item.action);
    for (const action of ['course_update', 'user_flag', 'spot_save', 'notice_save', 'setting_save']) assert.ok(actions.includes(action), action);
    await as(c);
    await assert.rejects(db.query('select * from public.daylog_admin_actions'), { code: '42501' });
    await assert.rejects(db.query('select * from public.daylog_account_flags'), { code: '42501' });

    // Hiding a journal and deleting a comment.
    await as(c);
    await call('journal_comment', [voyage, actor(401), 'create', '좋은 기록']);
    await as(admin);
    assert.equal(await call('admin_comment_delete', [actor(401), '운영 정책 위반'], {}), true);
    assert.equal(await call('admin_journal_hide', [voyage, '신고 처리'], {}), true);
    await role('anon');
    assert.equal(await call('public_journal', [voyage]), null);

    // Storage cleanup preview lists only unreferenced files.
    await sql("insert into storage.objects values('daylog-course-images',$1)", [admin + '/' + used + '/orphan.webp']);
    await as(admin);
    const orphans = (await rows('storage_orphans', [24])).map(item => item.path);
    assert.ok(orphans.includes(admin + '/' + used + '/orphan.webp'));
    assert.ok(!orphans.includes(course(admin, used).cover));

    // Account deletion: the official course used by B is scrubbed and archived; B's own unused course is removed.
    await role('service_role');
    const deletedAdminView = await call('account_delete_prepare', [admin]);
    assert.equal(deletedAdminView.coursesScrubbed, 1);
    const removal = await call('account_delete_prepare', [b]);
    assert.equal(removal.coursesRemoved, 1);
    assert.ok(removal.files.some(file => file.bucket === 'daylog-course-images'));
    await sql('delete from auth.users where id=$1', [b]);
    const [scrubbed] = await sql('select title,status,author_id,author_display_name,official from public.courses where id=$1', [used]);
    assert.equal(scrubbed.title, '삭제된 코스');
    assert.equal(scrubbed.status, 'archived');
    assert.equal(scrubbed.official, false);
    assert.equal((await sql('select count(*)::int n from public.courses where id=$1', [unused]))[0].n, 0);
    assert.equal((await sql('select count(*)::int n from public.voyages where user_id=$1', [b]))[0].n, 0);
    await sql('delete from auth.users where id=$1', [admin]);
    assert.equal((await sql('select author_id from public.courses where id=$1', [used]))[0].author_id, null);
    await role('anon');
    assert.equal((await rows('public_courses', [null])).length, 0);
  } finally { await db.close(); }
});
