import assert from 'node:assert/strict';
import test from 'node:test';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';
import { safeReturnPath } from '../public/js/auth-client.js';

const actor = n => 'aaaaaaaa-0000-4000-a000-' + String(n).padStart(12, '0');
const existing = actor(1), other = actor(2), fresh = actor(3);

test('Phase 6 회원 기능: 기존 회원 온보딩 제외, 필수 동의, 닉네임 중복, 선호 설정, 배 공개 범위, 프로필 사진 해제', async () => {
  const db = await isolatedDatabase({ members: true });
  const as = uid => db.exec(`reset role;set request.jwt.claim.sub='${uid}';set role authenticated;`);
  const call = async (name, args = [], casts = {}) => (await db.query('select public.daylog_' + name + '(' + args.map((_, i) => '$' + (i + 1) + (casts[i] || '')).join(',') + ') as result', args)).rows[0]?.result;
  try {
    // Users that existed before the migration are marked onboarded; a new account is not.
    await db.exec('reset role');
    await db.query('insert into auth.users values($1)', [fresh]);
    await as(existing);
    const before = await call('member_state');
    assert.equal(before.onboarded, true);
    assert.equal(before.boat.name, '나의 첫 돛단배');
    await as(fresh);
    assert.equal((await call('member_state')).onboarded, false);

    // Required consents and valid input are enforced by the database.
    const onboard = data => call('member_onboard', [JSON.stringify({ terms: true, privacy: true, nickname: '새 항해자', boatName: '바람', design: 'white', interests: ['date'], regions: ['seongsu'], ...data })]);
    await assert.rejects(onboard({ privacy: false }), { code: '22023' });
    await assert.rejects(onboard({ interests: ['casino'] }), { code: '22023' });
    await assert.rejects(onboard({ regions: ['atlantis'] }), { code: '22023' });
    await assert.rejects(onboard({ nickname: 'x' }), { code: '22023' });

    // Nicknames are unique regardless of case and spaces.
    await as(other);
    await call('profile_save', ['Wave', '', false, false]);
    await as(fresh);
    assert.equal(await call('nickname_available', [' wave ']), false);
    await assert.rejects(onboard({ nickname: 'WAVE' }), { code: '23505' });
    const state = await onboard({});
    assert.equal(state.onboarded, true);
    assert.equal(state.nickname, '새 항해자');
    assert.deepEqual(state.interests, ['date']);
    assert.equal(state.boat.design, 'white');
    assert.equal(state.boat.equipment.preset, 'cloud');
    assert.ok(state.termsAgreedAt);
    // A repeated submission does not overwrite anything.
    assert.equal((await onboard({ nickname: '다른 이름', boatName: '다른 배' })).nickname, '새 항해자');
    assert.equal(await call('nickname_available', ['새 항해자']), true, 'own nickname stays available to its owner');
    await as(other);
    assert.equal(await call('nickname_available', ['새 항해자']), false);
    await assert.rejects(call('profile_save', ['새 항해자', '', true, false]), { code: '23505' });
    assert.ok(await call('profile_save', ['물결', '', true, false]));

    // Preferences and marketing consent can be changed and withdrawn.
    await as(fresh);
    const updated = await call('member_preferences', [['solo', 'dog'], ['1120000000'], true], { 0: '::text[]', 1: '::text[]' });
    assert.deepEqual(updated.interests, ['solo', 'dog']);
    assert.equal(updated.marketing, true);
    assert.equal((await call('member_preferences', [[], [], false], { 0: '::text[]', 1: '::text[]' })).marketing, false);

    // Boat visibility on the public profile.
    await call('profile_save', ['새 항해자', '안녕하세요', true, false]);
    const publicId = (await call('member_state')).profileId;
    await call('profile_boat', [false]);
    await as(other);
    assert.equal((await call('profile', [publicId])).boat, null);
    await as(fresh);
    assert.ok((await call('profile', [publicId])).boat, 'the owner still sees their boat');

    // Profile photo can be removed; other users cannot read member state of someone else.
    await db.exec('reset role');
    await db.query("update public.explorer_profiles set avatar=$1 where user_id=$2", [actor(50), fresh]);
    await as(fresh);
    assert.equal(await call('avatar_clear'), actor(50));
    assert.equal((await call('member_state')).avatar, null);
    await db.exec("reset role;set request.jwt.claim.sub='';set role anon;");
    await assert.rejects(call('member_state'), { code: '42501' });
    assert.equal(await call('nickname_available', ['아무도없음']), true);
  } finally { await db.close(); }
});

test('로그인 이후 복귀 경로는 같은 출처의 DAYLOG 화면만 허용한다', () => {
  const origin = 'https://daylog.example';
  for (const path of ['/welcome?next=/my-log', '/settings', '/my-log?tab=journals', '/courses/seongsu-walk'])
    assert.equal(safeReturnPath(path, origin), path);
  for (const path of ['https://evil.example/my-log', '//evil.example/x', '/login', '/signup', 'javascript:alert(1)', '/api/daylog/admin/overview'])
    assert.equal(safeReturnPath(path, origin), '/', path);
});

test('회원 화면은 비밀번호를 주소에 싣지 않고 오류 사유는 정해진 문구만 보여준다', async () => {
  const { authPage } = await import('../lib/daylog-auth-views.js');
  for (const kind of ['login', 'signup', 'forgot', 'reset']) assert.match(authPage(kind), /method="post"/, kind);
  const injected = authPage('auth-error', { reason: '<script>alert(1)</script>' });
  assert.doesNotMatch(injected, /<script>/);
  assert.match(authPage('auth-error', { reason: 'expired' }), /만료/);
  assert.match(authPage('auth-error', { reason: 'oauth' }), /간편 로그인/);
  // Optional marketing consent is never pre-checked.
  assert.doesNotMatch(authPage('signup'), /name="marketing"[^>]*checked/);
});

test('로그인 유지를 끄면 세션을 sessionStorage에, 켜면 localStorage에 저장한다', async () => {
  const { setSessionScope, sessionStore } = await import('../public/js/auth-client.js');
  const memory = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key), map }; };
  const browser = { localStorage: memory(), sessionStorage: memory() };
  const store = sessionStore(browser);
  setSessionScope(false, browser);
  store.setItem('sb-x-auth-token', 'short');
  assert.equal(browser.sessionStorage.getItem('sb-x-auth-token'), 'short');
  assert.equal(browser.localStorage.getItem('sb-x-auth-token'), null);
  setSessionScope(true, browser);
  store.setItem('sb-x-auth-token', 'long');
  assert.equal(browser.localStorage.getItem('sb-x-auth-token'), 'long');
  store.removeItem('sb-x-auth-token');
  assert.equal(browser.sessionStorage.getItem('sb-x-auth-token'), null, 'sign-out clears both stores');
});

test('화면 검수 페이지는 개발 환경에서 명시적으로 켰을 때만 열린다', async () => {
  const { reviewEnabled } = await import('../lib/daylog-review.js');
  assert.equal(reviewEnabled({}), false);
  assert.equal(reviewEnabled({ DAYLOG_DESIGN_REVIEW: '1' }), true);
  assert.equal(reviewEnabled({ DAYLOG_DESIGN_REVIEW: '1', VERCEL: '1' }), false, 'never on Vercel');
  assert.equal(reviewEnabled({ DAYLOG_DESIGN_REVIEW: '1', NODE_ENV: 'production' }), false, 'never in production');
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/design-review`);
    assert.equal(response.status, 404, 'disabled by default');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
