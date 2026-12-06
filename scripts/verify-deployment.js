import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function verifyDeployment(origin, month, fetcher = fetch) {
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('경로·인증정보가 없는 서비스 origin을 입력해주세요.');
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('검증할 월을 YYYY-MM 형식으로 입력해주세요.');
  const results = [];
  async function check(path, status, inspect) {
    try {
      const response = await fetcher(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(35000) });
      assert.equal(response.status, status, `HTTP ${response.status}, expected ${status}`);
      await inspect?.(response);
      results.push({ path, passed: true, status: response.status });
    } catch (error) {
      results.push({ path, passed: false, reason: error instanceof assert.AssertionError ? error.message.split('\n')[0] : '응답 확인 실패' });
    }
  }
  const html = marker => async response => {
    assert.match(response.headers.get('content-type') || '', /text\/html/);
    assert.ok((await response.text()).includes(marker), 'Expected HTML content');
  };
  const jsonArray = key => async response => {
    assert.match(response.headers.get('content-type') || '', /application\/json/);
    assert.ok(Array.isArray((await response.json())[key]), `Expected ${key} array`);
  };
  await Promise.all([
    check('/', 200, html('data-screen="home"')),
    check('/terms', 200, html('서비스 이용약관')),
    check('/day/seongsu-forest-night-view', 200, html('서울숲 산책하고 응봉산 야경까지')),
    check('/day/seongsu-saturday', 200, html('성수에서 보낸 토요일')),
    check('/login', 200, html('login-form')),
    check('/admin.html', 200, html('adminGoogleLogin')),
    check('/auth-callback.html', 200, html('callbackMessage')),
    ...['auth', 'admin', 'auth-callback'].map(name => check(`/js/${name}.bundle.js`, 200, async response => {
      assert.match(response.headers.get('content-type') || '', /javascript/);
      assert.ok((await response.text()).length > 1000, 'Expected built JS');
    })),
    check('/api/auth/config', 200, async response => {
      const config = await response.json();
      assert.deepEqual(Object.keys(config).sort(), ['anonKey', 'naverProvider', 'providers', 'url']);
      assert.ok(config.url && config.anonKey, 'Expected public Auth configuration');
      assert.match(response.headers.get('cache-control') || '', /no-store/);
      assert.ok(!config.anonKey.startsWith('sb_secret_'), 'Secret key must not be public');
      if (config.anonKey.split('.').length === 3) {
        const claims = JSON.parse(Buffer.from(config.anonKey.split('.')[1], 'base64url').toString());
        assert.notEqual(claims.role, 'service_role', 'Service role key must not be public');
      }
    }),
    check(`/api/shows?month=${month}`, 200, jsonArray('shows')),
    check(`/api/exhibitions?month=${month}`, 200, jsonArray('exhibitions')),
    check(`/api/events?month=${month}`, 200, jsonArray('events')),
    check('/api/regions', 200, jsonArray('regions')),
    ...['shows', 'exhibitions', 'events'].map(route => check(`/api/${route}?month=invalid`, 400, jsonError)),
    check('/api/not-found', 404, jsonError),
    ...['/.env', '/.env.local', '/server.js', '/package.json', '/supabase/preflight_phase4b.sql', '/scripts/ingest-kopis.js'].map(path => check(path, 404)),
  ]);
  return results;
}
async function jsonError(response) { assert.equal(typeof (await response.json()).error, 'string'); }

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    const [origin, month] = process.argv.slice(2);
    if (!origin || !month) throw new Error('사용법: npm run verify:deployment -- <실제 서비스 origin> <YYYY-MM>');
    const results = await verifyDeployment(origin, month);
    console.log(JSON.stringify({ origin, month, passed: results.filter(row => row.passed).length, total: results.length, results }, null, 2));
    if (results.some(row => !row.passed)) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
