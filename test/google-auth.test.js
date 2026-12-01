import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeReturnPath, safeReturnPath, startOAuth, finishOAuth, createAuthClient } from '../public/js/auth-client.js';

function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
function browser(path = '/admin.html?tab=review#list') {
  return { location: new URL('http://localhost:4000' + path), sessionStorage: storage(), dispatchEvent() {} };
}

test('Google 로그인은 PKCE 콜백 주소를 사용하고 원래 주소를 한 번만 복원한다', async () => {
  const page = browser(); let request;
  await startOAuth({ auth: { getSession: async () => ({ data: { session: null } }), signInWithOAuth: async args => { request = args; return {}; } } }, 'google', page);
  assert.deepEqual(request, { provider: 'google', options: { redirectTo: 'http://localhost:4000/auth-callback.html' } });
  assert.equal(consumeReturnPath(page.sessionStorage, page.location.origin), '/admin.html?tab=review#list');
  assert.equal(consumeReturnPath(page.sessionStorage, page.location.origin), '/');
});

test('기존 세션이 있으면 OAuth로 계정을 덮어쓰지 않는다', async () => {
  let called = false;
  await assert.rejects(startOAuth({ auth: { getSession: async () => ({ data: { session: { user: { id: 'existing' } } } }), signInWithOAuth: async () => { called = true; } } }, 'google', browser()), /로그아웃/);
  assert.equal(called, false);
});

test('로그인 시작 오류는 복귀 정보를 지우고 다시 시도할 수 있다', async () => {
  const page = browser();
  await assert.rejects(startOAuth({ auth: { getSession: async () => ({ data: { session: null } }), signInWithOAuth: async () => ({ error: new Error('provider disabled') }) } }, 'google', page), /provider disabled/);
  assert.equal(consumeReturnPath(page.sessionStorage, page.location.origin), '/');
});

test('복귀 주소는 현재 출처의 앱 화면만 허용하고 만료된 정보는 폐기한다', () => {
  const origin = 'http://localhost:4000';
  for (const path of ['/calendar', '/calendar.html']) assert.equal(safeReturnPath(path + '?view=month', origin), path + '?view=month');
  for (const value of ['https://evil.test/admin.html', '//evil.test/', 'javascript:alert(1)', '/auth-callback.html', '/api/auth/config']) assert.equal(safeReturnPath(value, origin), '/');
  const page = browser();
  page.sessionStorage.setItem('duck-calendar:oauth-return:v1', JSON.stringify({ path: '/admin.html', at: 1 }));
  assert.equal(consumeReturnPath(page.sessionStorage, origin, 1000000), '/');
  page.sessionStorage.setItem('duck-calendar:oauth-return:v1', '{broken');
  assert.equal(consumeReturnPath(page.sessionStorage, origin), '/');
});

test('콜백은 코드를 교환한 세션만 성공으로 처리한다', async () => {
  let received;
  const session = { user: { id: 'google-user' } };
  const client = { auth: { exchangeCodeForSession: async (...args) => { received = args; return { data: { session } }; } } };
  assert.equal(await finishOAuth(client, 'http://localhost:4000/auth-callback.html?code=one-use&sb_flow_id=flow'), session);
  assert.deepEqual(received, ['one-use', { flowId: 'flow' }]);
  await assert.rejects(finishOAuth({ auth: { exchangeCodeForSession: async () => ({ data: {}, error: new Error('expired') }) } }, 'http://localhost:4000/auth-callback.html?code=expired'), /완료하지 못/);
});

test('취소·코드 누락은 세션 교환을 호출하지 않는다', async () => {
  const client = { auth: { exchangeCodeForSession: () => { throw new Error('unexpected'); } } };
  await assert.rejects(finishOAuth(client, 'http://localhost:4000/auth-callback.html?error=access_denied'), /취소/);
  await assert.rejects(finishOAuth(client, 'http://localhost:4000/auth-callback.html'), /코드가 없/);
});

test('일반 화면과 콜백은 같은 Supabase 세션 키를 사용한다', async () => {
  const config = { url: 'https://auth-test.supabase.co', anonKey: 'public-test-key' };
  const main = createAuthClient(config); const callback = createAuthClient(config, true);
  assert.equal(main.auth.storageKey, callback.auth.storageKey);
  assert.equal(main.auth.flowType, 'pkce');
  assert.equal(callback.auth.detectSessionInUrl, false);
  await main.auth.stopAutoRefresh(); await callback.auth.stopAutoRefresh();
});

test('실제 Supabase SDK로 OAuth 코드 교환·세션 복원·로그아웃·이메일 로그인을 확인한다', async () => {
  const originalFetch = globalThis.fetch;
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'member@example.test', aud: 'authenticated', role: 'authenticated' };
  const token = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.signature';
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), body: options.body ? JSON.parse(options.body) : null });
    if (String(url).includes('/token?')) return Response.json({ access_token: token, refresh_token: 'test-refresh', expires_in: 3600, token_type: 'bearer', user });
    if (String(url).includes('/logout')) return new Response(null, { status: 204 });
    throw new Error('Unexpected auth request');
  };
  const client = createAuthClient({ url: 'https://sdk-test.supabase.co', anonKey: 'public-test' }, true);
  try {
    await startOAuth(client, 'google', browser('/?month=2026-12#calendar'));
    const session = await finishOAuth(client, 'http://localhost:4000/auth-callback.html?code=test-code');
    assert.equal(session.user.id, user.id);
    assert.equal(requests[0].body.auth_code, 'test-code');
    assert.ok(requests[0].body.code_verifier.length >= 43);
    assert.equal((await client.auth.getSession()).data.session.user.id, user.id);
    assert.equal((await client.auth.signOut()).error, null);
    assert.equal((await client.auth.getSession()).data.session, null);
    const email = await client.auth.signInWithPassword({ email: user.email, password: 'test-password' });
    assert.equal(email.error, null);
    assert.equal(email.data.user.id, user.id);
    assert.equal(requests.at(-1).body.email, user.email);
    await client.auth.signOut();
  } finally { await client.auth.stopAutoRefresh(); globalThis.fetch = originalFetch; }
});

test('브라우저에 제공하는 인증 파일에는 서버 비밀값이 없다', async () => {
  await import('dotenv/config');
  const { readFile } = await import('node:fs/promises');
  const secrets = Object.entries(process.env).filter(([name, value]) => /(?:SERVICE_ROLE|SECRET|KOPIS_API_KEY|CULTURE_API_KEY)/.test(name) && value && value.length >= 12);
  for (const file of ['culture-calendar.html', 'admin.html', 'auth-callback.html', 'js/app.js', 'js/auth-client.js', 'js/auth.js', 'js/admin.js', 'js/auth-callback.js', 'js/auth.bundle.js', 'js/admin.bundle.js', 'js/auth-callback.bundle.js']) {
    const source = await readFile(new URL('../public/' + file, import.meta.url), 'utf8');
    for (const [name, secret] of secrets) assert.equal(source.includes(secret), false, `${file}: ${name} must remain server-side`);
  }
});

test('기존 이메일 토큰 링크는 implicit 세션 처리를 유지한다', async () => {
  const previousLocation = globalThis.location;
  globalThis.location = { hash: '#access_token=legacy-email-token&type=recovery' };
  const client = createAuthClient({ url: 'https://legacy-test.supabase.co', anonKey: 'public-test' });
  try { assert.equal(client.auth.flowType, 'implicit'); }
  finally { await client.auth.stopAutoRefresh(); globalThis.location = previousLocation; }
});

test('HTTPS 배포 출처에서 시작한 OAuth는 같은 출처의 콜백과 관리자 화면으로 돌아간다', async () => {
  const page = browser(); page.location = new URL('https://app.example.test/admin.html#review');
  let redirectTo;
  await startOAuth({ auth: { getSession: async () => ({ data: { session: null } }), signInWithOAuth: async args => { redirectTo = args.options.redirectTo; return {}; } } }, 'google', page);
  assert.equal(redirectTo, 'https://app.example.test/auth-callback.html');
  assert.equal(consumeReturnPath(page.sessionStorage, page.location.origin), '/admin.html#review');
});
