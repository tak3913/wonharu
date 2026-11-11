import test from 'node:test';
import assert from 'node:assert/strict';
import { getShow, listShows, KopisError } from '../lib/kopis.js';
import app from '../server.js';

const key = process.env.KOPIS_API_KEY;
process.env.KOPIS_API_KEY = 'test-key';
const fetcher = xml => async (url) => {
  assert.equal(url.searchParams.get('service'), 'test-key');
  return { ok: true, text: async () => xml };
};

test('month request uses KOPIS 31-day window and maps XML list', async () => {
  let called;
  const result = await listShows({ month: '2026-09', page: 2, rows: 30 }, async url => {
    called = url;
    return fetcher('<dbs><db><mt20id>PF123456</mt20id><prfnm>공연 A</prfnm><prfpdfrom>2026.09.05</prfpdfrom><prfpdto>2026.10.01</prfpdto><genrenm>연극</genrenm><poster>http://www.kopis.or.kr/a.jpg</poster></db></dbs>')(url);
  });
  assert.equal(called.searchParams.get('stdate'), '20260901');
  assert.equal(called.searchParams.get('eddate'), '20260930');
  assert.equal(called.searchParams.get('cpage'), '2');
  assert.equal(result.shows[0].id, 'PF123456');
  assert.equal(result.shows[0].genre, '연극');
  assert.equal(result.hasMore, false);
});

test('date lookup requests only the selected day', async () => {
  let requested;
  await listShows({ date: '2026-09-29', rows: 100 }, async url => {
    requested = url;
    return fetcher('<dbs/>')(url);
  });
  assert.equal(requested.searchParams.get('stdate'), '20260929');
  assert.equal(requested.searchParams.get('eddate'), '20260929');
  assert.equal(requested.searchParams.get('rows'), '100');
});

test('detail includes performance time and ticket links; empty list stays empty', async () => {
  const detail = await getShow('PF123456', fetcher('<dbs><db><mt20id>PF123456</mt20id><prfnm>공연 A</prfnm><dtguidance>토요일(19:00)</dtguidance><relates><relate><relatenm>예매처</relatenm><relateurl>https://tickets.example/show</relateurl></relate></relates></db></dbs>'));
  assert.equal(detail.schedule, '토요일(19:00)');
  assert.equal(detail.ticketLinks[0].url, 'https://tickets.example/show');
  const empty = await listShows({ month: '2026-02' }, fetcher('<dbs/>'));
  assert.deepEqual(empty.shows, []);
});

test('invalid and unavailable upstream responses fail visibly', async () => {
  await assert.rejects(listShows({ month: '2026-02' }, fetcher('not xml')), KopisError);
  await assert.rejects(getShow('PF123456', async () => ({ ok: false, status: 503 })), KopisError);
});

test('server rejects invalid month without contacting KOPIS', async () => {
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/shows?month=bad`);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, '날짜 또는 페이지 값이 올바르지 않습니다.');
  } finally { server.close(); }
});

test.after(() => { if (key === undefined) delete process.env.KOPIS_API_KEY; else process.env.KOPIS_API_KEY = key; });
