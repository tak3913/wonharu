import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { createPublicEventsService, mapPublicEvent } from '../lib/public-events.js';
import { eventJsonLd, eventMarkupAllowed, indexability, richResultCheck, robotsTxt, siteUrl, sitemapEntries } from '../lib/seo.js';

const SITE = 'https://sailro.vercel.app';
const ID = '11111111-1111-1111-1111-111111111111';
const THIN_ID = '33333333-3333-3333-3333-333333333333';
const PAST_ID = '44444444-4444-4444-4444-444444444444';
const venue = { id: '22222222-2222-2222-2222-222222222222', name: '광교 공연장', address: '경기도 수원시 영통구 광교로 1',
  sido_code: '4100000000', sido_name: '경기도', sigungu_code: '4111700000', sigungu_name: '수원시 영통구',
  city_code: '4111000000', city_name: '수원시', district_code: '4111700000', district_name: '영통구',
  location_status: 'verified', region_status: 'verified' };
const row = { id: ID, title: '광교 가을 연극 <script>alert(1)</script>', category: 'performance',
  description: '관리자가 확인한 공식 공연 소개입니다. 가족이 함께 볼 수 있는 연극입니다.', publication_status: 'published',
  operation_status: 'scheduled', poster_url: 'https://example.org/poster.jpg', start_date: '2099-11-10', end_date: '2099-11-10',
  details: { genre: '연극' }, updated_at: '2026-11-10T03:00:00Z', venues: venue };
const event = mapPublicEvent(row);
const thin = mapPublicEvent({ ...row, id: THIN_ID, title: '설명 없는 행사', description: '' });
const past = mapPublicEvent({ ...row, id: PAST_ID, title: '지난 공연', start_date: '2020-01-01', end_date: '2020-01-02' });
const RUN_ID = '55555555-5555-5555-5555-555555555555';
const run = mapPublicEvent({ ...row, id: RUN_ID, title: '장기 공연', start_date: '2099-11-01', end_date: '2099-12-31' });

function fakeService(events, { fail = false } = {}) {
  return {
    async listPublished({ endFrom = null, limit = 1000, offset = 0 } = {}) {
      if (fail) throw new Error('db down');
      const rows = events.filter(item => !endFrom || item.endDate.replaceAll('.', '-') >= endFrom);
      return { events: rows.slice(offset, offset + limit), total: rows.length };
    },
    async detail(id) {
      if (fail) throw new Error('db down');
      return events.find(item => item.id === `db:${id}`) || null;
    },
  };
}

async function withServer(service, run) {
  const previous = { ...process.env };
  Object.assign(process.env, { SITE_URL: SITE, SUPABASE_URL: 'https://seo-test.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_test',
    KOPIS_API_KEY: 'k', CULTURE_API_KEY: 'c' });
  const { default: app } = await import('../server.js');
  const { setSeoService } = await import('../routes/seo.js');
  setSeoService(service);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally {
    await new Promise(resolve => server.close(resolve));
    for (const key of ['SITE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'KOPIS_API_KEY', 'CULTURE_API_KEY']) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
}
const ldBlocks = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

test('API 응답은 noindex 헤더를 가지며 기존 JSON 오류 형식을 유지한다', async () => {
  await withServer(fakeService([]), async origin => {
    const response = await fetch(`${origin}/api/not-found`);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.equal(typeof (await response.json()).error, 'string');
    const config = await fetch(`${origin}/api/auth/config`);
    assert.equal(config.headers.get('x-robots-tag'), 'noindex');
  });
});

test('구조화 데이터와 색인 판단은 검증된 값만 사용하고 리치 결과 요건을 따로 표시한다', () => {
  assert.equal(indexability(event).indexable, true);
  assert.deepEqual(indexability(thin).missing, ['description']);
  const check = richResultCheck(event);
  assert.equal(check.eligibleBasics, true);
  assert.equal(check.timeConfirmed, false);
  const noPoster = eventJsonLd({ ...event, posterUrl: 'http://insecure.example/p.jpg', status: 'unknown', venue: '', address: '' }, SITE);
  assert.ok(!('image' in noPoster) && !('eventStatus' in noPoster) && !('location' in noPoster));
  assert.equal(siteUrl('javascript:alert(1)'), SITE);
  assert.equal(siteUrl('https://example.com/path'), SITE);
  assert.equal(siteUrl('https://www.example.com'), 'https://www.example.com');
  assert.deepEqual(sitemapEntries([past], SITE, '2026-11-11').map(entry => entry.loc), [`${SITE}/`, `${SITE}/discover`, `${SITE}/explore`]);
  assert.deepEqual(indexability(past, '2026-11-11').missing, ['expired'], '종료 30일이 지나면 색인하지 않는다');
  assert.equal(indexability({ ...past, endDate: '2026.10.20' }, '2026-11-11').indexable, true, '종료 직후 30일은 유지');
  assert.equal(richResultCheck(run).eventMarkup, false);
  assert.equal(eventMarkupAllowed({ ...run, category: 'festival', startDate: '2099.05.01', endDate: '2099.05.03' }), true);
});


test('robots.txt와 sitemap.xml은 원하루 공개 화면(홈·서울 행사·추천 코스·정책)만 안내한다', async () => {
  await withServer(fakeService([]), async origin => {
    const robots = await (await fetch(origin + '/robots.txt')).text();
    assert.match(robots, /Disallow: \/draw/);
    assert.match(robots, /Disallow: \/settings/);
    assert.match(robots, new RegExp(`Sitemap: ${SITE}/sitemap.xml`));
    const response = await fetch(origin + '/sitemap.xml');
    assert.equal(response.status, 200);
    const xml = await response.text();
    assert.equal(XMLValidator.validate(xml), true);
    const urls = [new XMLParser().parse(xml).urlset.url].flat().map(item => item.loc);
    assert.ok(urls.includes(SITE + '/'));
    assert.ok(urls.includes(SITE + '/seoul-events'));
    assert.ok(urls.includes(SITE + '/day/seongsu-forest-night-view'));
    assert.ok(urls.every(url => !/\/(courses|journals|community|events)\b/.test(url)));
  });
});
