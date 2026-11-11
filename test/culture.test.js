import test from 'node:test';
import assert from 'node:assert/strict';
import { getExhibition, listExhibitions, CultureError } from '../lib/culture.js';
import app from '../server.js';

const previous = process.env.CULTURE_API_KEY;
process.env.CULTURE_API_KEY = 'test-key';
const response = xml => ({ ok: true, status: 200, text: async () => xml });

test('exhibition list uses D000 and maps dates, pagination, and image', async () => {
  let requested;
  const result = await listExhibitions({ month: '2026-09', page: 2, rows: 30 }, async url => {
    requested = url;
    return response('<response><header><resultCode>00</resultCode></header><body><totalCount>90</totalCount><items><item><seq>12345</seq><title>빛의 전시</title><startDate>20260901</startDate><endDate>20261020</endDate><place>미술관</place><realmName>전시</realmName><thumbnail>https://example.org/poster.jpg</thumbnail></item></items></body></response>');
  });
  assert.equal(requested.searchParams.get('realmCode'), 'D000');
  assert.equal(requested.pathname, '/B553457/cultureinfo/realm2');
  assert.equal(requested.searchParams.get('from'), '20260901');
  assert.equal(requested.searchParams.get('to'), '20260930');
  assert.equal(requested.searchParams.get('serviceKey'), 'test-key');
  assert.equal(result.exhibitions[0].id, 'culture:12345');
  assert.equal(result.exhibitions[0].startDate, '2026.09.01');
  assert.equal(result.hasMore, true);
});

test('detail maps description and original link without passing unsafe URLs', async () => {
  const item = await getExhibition('12345', async () => response('<response><header><resultCode>00</resultCode></header><body><items><item><seq>12345</seq><title>빛의 전시</title><startDate>20260901</startDate><endDate>20261020</endDate><realmName>전시</realmName><contents1>전시 소개</contents1><url>https://example.org/exhibit</url><imgUrl>javascript:alert(1)</imgUrl></item></items></body></response>'));
  assert.equal(item.synopsis, '전시 소개');
  assert.equal(item.ticketLinks[0].url, 'https://example.org/exhibit');
  assert.equal(item.posterUrl, null);
});

test('date lookup requests only the selected day', async () => {
  let requested;
  await listExhibitions({ date: '2026-09-29', rows: 100 }, async url => {
    requested = url;
    return response('<response><body><totalCount>0</totalCount><items/></body></response>');
  });
  assert.equal(requested.searchParams.get('from'), '20260929');
  assert.equal(requested.searchParams.get('to'), '20260929');
  assert.equal(requested.searchParams.get('numOfrows'), '100');
});

test('falls back to the older official path when the newer path is unavailable', async () => {
  const paths = [];
  const result = await listExhibitions({ month: '2026-09' }, async url => {
    paths.push(url.pathname);
    return paths.length === 1
      ? response('<OpenAPI_ServiceResponse><cmmMsgHeader><returnReasonCode>12</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>')
      : response('<response><body><totalCount>0</totalCount><items/></body></response>');
  });
  assert.equal(paths.length, 2);
  assert.deepEqual(result.exhibitions, []);
});

test('invalid XML and invalid route ID return errors', async () => {
  await assert.rejects(listExhibitions({ month: '2026-09' }, async () => response('invalid')), CultureError);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const result = await fetch(`http://127.0.0.1:${server.address().port}/api/exhibitions/not-an-id`);
    assert.equal(result.status, 400);
  } finally { server.close(); }
});

test.after(() => { if (previous === undefined) delete process.env.CULTURE_API_KEY; else process.env.CULTURE_API_KEY = previous; });
