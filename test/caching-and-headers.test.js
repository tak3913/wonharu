import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { listShows } from '../lib/kopis.js';
import { listExhibitions } from '../lib/culture.js';

test('KOPIS·문화포털 포스터는 https로 바꾸고 다른 호스트의 http 주소는 그대로 둔다', async () => {
  const previous = { k: process.env.KOPIS_API_KEY, c: process.env.CULTURE_API_KEY };
  Object.assign(process.env, { KOPIS_API_KEY: 'k', CULTURE_API_KEY: 'c' });
  try {
    const kopis = await listShows({ month: '2026-11' }, async () => new Response(`<dbs><db><mt20id>PF123456</mt20id><prfnm>공연</prfnm>
      <poster>http://www.kopis.or.kr/upload/a.png</poster></db><db><mt20id>PF123457</mt20id><prfnm>공연2</prfnm><poster>http://other.example/a.png</poster></db></dbs>`));
    assert.deepEqual(kopis.shows.map(show => show.posterUrl), ['https://www.kopis.or.kr/upload/a.png', 'http://other.example/a.png']);
    const culture = await listExhibitions({ month: '2026-11' }, async () => new Response(`<response><header><resultCode>00</resultCode></header><body><totalCount>1</totalCount><items><item>
      <seq>1</seq><title>전시</title><realmName>전시</realmName><thumbnail>http://www.culture.go.kr/upload/b.jpg</thumbnail></item></items></body></response>`));
    assert.equal(culture.exhibitions[0].posterUrl, 'https://www.culture.go.kr/upload/b.jpg');
  } finally {
    for (const [key, value] of [['KOPIS_API_KEY', previous.k], ['CULTURE_API_KEY', previous.c]]) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('성공한 공연·전시 API만 CDN 캐시하고 오류는 캐시하지 않으며 보안 헤더를 붙인다', async () => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  console.error = () => {};
  const previous = { k: process.env.KOPIS_API_KEY, c: process.env.CULTURE_API_KEY };
  let kopisUp = true;
  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'www.kopis.or.kr') return kopisUp ? new Response('<dbs></dbs>') : new Response('down', { status: 500 });
    if (url.hostname === 'apis.data.go.kr') return new Response('<response><body><totalCount>0</totalCount><items/></body></response>');
    return originalFetch(input, options);
  };
  Object.assign(process.env, { KOPIS_API_KEY: 'k', CULTURE_API_KEY: 'c' });
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const path of ['/api/shows?month=2026-11', '/api/exhibitions?month=2026-11']) {
      const response = await originalFetch(origin + path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get('cache-control'), /s-maxage=600/);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('x-frame-options'), 'DENY');
    }
    kopisUp = false;
    const failed = await originalFetch(`${origin}/api/shows?month=2026-12`);
    assert.equal(failed.status, 502);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch((await originalFetch(`${origin}/api/shows?month=bad`)).headers.get('cache-control') || '', /s-maxage/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    globalThis.fetch = originalFetch; console.error = originalError;
    for (const [key, value] of [['KOPIS_API_KEY', previous.k], ['CULTURE_API_KEY', previous.c]]) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
