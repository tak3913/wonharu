import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { verifyDeployment } from '../scripts/verify-deployment.js';

// Only external providers are substituted. Requests still traverse the real Express app.
test('배포 확인 스크립트로 정적 화면·인증 설정·API 라우팅·내부 파일 차단을 검사한다', async () => {
  const originalFetch = globalThis.fetch;
  const previous = { ...process.env };
  Object.assign(process.env, { SUPABASE_URL: 'https://deployment-test.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_test',
    SUPABASE_SERVICE_ROLE_KEY: '', KOPIS_API_KEY: 'test-kopis-key', CULTURE_API_KEY: 'test-culture-key' });
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'www.kopis.or.kr') return new Response('<dbs></dbs>');
    if (url.hostname === 'apis.data.go.kr') return new Response('<response><body><totalCount>0</totalCount><items/></body></response>');
    if (url.hostname === 'deployment-test.supabase.co') return Response.json([], { headers: { 'Content-Range': '*/0' } });
    if (url.hostname === '127.0.0.1') return originalFetch(input, options);
    throw new Error('Unexpected external request');
  };
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const results = await verifyDeployment(origin, '2026-11');
    assert.equal(results.length, 21);
    assert.deepEqual(results.filter(row => !row.passed), []);
    for (const key of ['sb_secret_test', Buffer.from('{}').toString('base64url') + '.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.test']) {
      process.env.SUPABASE_ANON_KEY = key;
      const response = await originalFetch(origin + '/api/auth/config');
      assert.equal(response.status, 503);
      assert.equal((await response.text()).includes(key), false);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    globalThis.fetch = originalFetch;
    for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'KOPIS_API_KEY', 'CULTURE_API_KEY']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});

test('배포 확인은 인증정보가 들어간 주소와 잘못된 월을 거절한다', async () => {
  const unreachable = () => { throw new Error('must not request'); };
  await assert.rejects(verifyDeployment('https://user:password@example.test/', '2026-11', unreachable), /인증정보/);
  await assert.rejects(verifyDeployment('https://example.test/callback', '2026-11', unreachable), /origin/);
  await assert.rejects(verifyDeployment('https://example.test', '2026-13', unreachable), /YYYY-MM/);
});
