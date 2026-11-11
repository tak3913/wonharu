import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

// 운영 정보(환경변수 이름, .env, Supabase 등)는 서버 로그에만 남기고 화면 응답에는 안내 문구만 보낸다.
test('외부 API 키·로그인 설정 누락 시 사용자 응답에 개발용 문구를 노출하지 않는다', async () => {
  const keys = ['KOPIS_API_KEY', 'CULTURE_API_KEY', 'SUPABASE_URL', 'SUPABASE_ANON_KEY'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  const { default: app } = await import('../server.js');
  for (const key of keys) process.env[key] = '';
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const [path, expected] of [['/api/shows?month=2026-11', '공연 정보를 잠시 불러오지 못했습니다.'],
      ['/api/exhibitions?month=2026-11', '전시 정보를 잠시 불러오지 못했습니다.'],
      ['/api/auth/config', '로그인 서비스를 준비하지 못했습니다. 잠시 후 다시 시도해주세요.']]) {
      const response = await fetch(origin + path);
      assert.equal(response.status, 503, path);
      const { error } = await response.json();
      assert.equal(error, expected);
      assert.doesNotMatch(error, /\.env|API_KEY|Supabase|KOPIS|DB/);
    }
    assert.ok(logged.some(line => line.includes('KOPIS_API_KEY')), '운영자는 서버 로그에서 원인을 확인할 수 있다');
    assert.ok(logged.some(line => line.includes('SUPABASE_URL')));
    assert.equal((await (await fetch(`${origin}/api/shows?month=bad`)).json()).error, '날짜 또는 페이지 값이 올바르지 않습니다.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    console.error = originalError;
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});
