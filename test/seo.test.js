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

test('기존 SAIL로 홈페이지는 메타데이터·canonical·OG·Twitter·favicon·JSON-LD를 초기 HTML로 제공한다', async () => {
  await withServer(fakeService([]), async origin => {
    const response = await fetch(origin + '/sailro');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<html lang="ko">/);
    // 세일로 2주 검증 홈(config/sailro.json validationHome)
    assert.match(html, /<title>SAIL로 — 누군가의 항로, 나만의 모험\.<\/title>/);
    assert.equal(meta(html, 'name', 'description'), '다른 사람의 경험을 따라, 새로운 여행을 떠나보세요.');
    assert.equal(meta(html, 'property', 'og:site_name'), 'SAIL로');
    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}/sailro">`));
    assert.equal(meta(html, 'property', 'og:url'), `${SITE}/sailro`);
    assert.equal(meta(html, 'property', 'og:image'), `${SITE}/assets/brand/share.jpg`);
    assert.equal(meta(html, 'name', 'twitter:card'), 'summary_large_image');
    assert.match(meta(html, 'name', 'robots'), /^index, follow/);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
    assert.match(html, /<a href="\/events">/);
    assert.equal(ldBlocks(html)[0].name, 'SAIL로');
  });
  for (const file of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'assets/brand/share.jpg', 'assets/seoul-hero-800.webp', 'assets/seoul-hero-1600.webp']) {
    assert.ok((await stat(new URL(`../public/${file}`, import.meta.url))).size > 0, file);
  }
  for (const page of ['admin.html', 'auth-callback.html']) {
    assert.match(await readFile(new URL(`../public/${page}`, import.meta.url), 'utf8'), /<meta name="robots" content="noindex, nofollow">/);
  }
});

test('robots.txt는 공개 페이지를 허용하고 내부 화면을 제외하며 운영 사이트맵을 안내한다', async () => {
  await withServer(fakeService([]), async origin => {
    const response = await fetch(`${origin}/robots.txt`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/plain/);
    const body = await response.text();
    assert.equal(body, robotsTxt(SITE));
    for (const line of ['Allow: /', 'Disallow: /api/auth/', 'Disallow: /?detail=', `Sitemap: ${SITE}/sitemap.xml`]) assert.ok(body.includes(line), line);
    // 관리자·콜백은 차단하지 않아야 크롤러가 noindex 메타를 읽는다.
    assert.ok(!body.includes('Disallow: /events') && !body.includes('admin') && !body.includes('auth-callback'));
  });
});

test('sitemap.xml은 게시·검증·정보가 충분한 행사만 정규 URL로 포함한다', async () => {
  await withServer(fakeService([event, thin, past]), async origin => {
    const response = await fetch(`${origin}/sitemap.xml`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/xml/);
    assert.match(response.headers.get('cache-control'), /s-maxage=3600/);
    const xml = await response.text();
    assert.equal(XMLValidator.validate(xml), true);
    const urls = [new XMLParser().parse(xml).urlset.url].flat().map(item => item.loc);
    assert.deepEqual(urls, [`${SITE}/`, `${SITE}/discover`, `${SITE}/explore`, `${SITE}/events`, `${SITE}/events/${ID}`], '종료된 행사와 정보 부족 행사는 사이트맵에서 제외');
    assert.ok(!xml.includes(THIN_ID) && !xml.includes('admin') && urls.every(url => !url.includes('?')));
    for (const url of urls.slice(2)) assert.equal((await fetch(url.replace(SITE, origin))).status, 200, url);
  });
  await withServer(fakeService([]), async origin => {
    const urls = [new XMLParser().parse(await (await fetch(`${origin}/sitemap.xml`)).text()).urlset.url].flat().map(item => item.loc);
    assert.deepEqual(urls, [`${SITE}/`, `${SITE}/discover`, `${SITE}/explore`], '데이터가 없으면 가짜 행사 URL을 만들지 않는다');
  });
  await withServer(fakeService([], { fail: true }), async origin => {
    const response = await fetch(`${origin}/sitemap.xml`);
    assert.equal(response.status, 503);
    assert.ok(response.headers.get('retry-after'));
  });
});

test('공연 상세 페이지는 JavaScript 없이 제목·날짜·장소·설명·canonical·공유 메타·JSON-LD를 제공한다', async () => {
  await withServer(fakeService([event, thin]), async origin => {
    const response = await fetch(`${origin}/events/${ID}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), null);
    const html = await response.text();
    assert.ok(!html.includes('<script>alert(1)</script>'), '사용자 데이터는 HTML 이스케이프한다');
    assert.ok(html.includes('광교 가을 연극 &lt;script&gt;'));
    for (const text of ['2099.11.10 ~ 2099.11.10', '광교 공연장', '경기도 수원시 영통구 광교로 1', '관리자가 확인한 공식 공연 소개', '연극', '일정 확인 방법', '내 달력에 담기', '찜하기']) assert.ok(html.includes(text), text);
    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}/events/${ID}">`));
    assert.equal(meta(html, 'property', 'og:url'), `${SITE}/events/${ID}`);
    assert.equal(meta(html, 'property', 'og:image'), 'https://example.org/poster.jpg');
    assert.match(meta(html, 'name', 'robots'), /^index, follow/);
    assert.match(html, /href="\/\?detail=db%3A11111111-1111-1111-1111-111111111111&amp;action=save"/);
    const [ld, crumbs] = ldBlocks(html);
    assert.equal(ld['@type'], 'TheaterEvent');
    assert.equal(ld.startDate, '2099-11-10');
    assert.equal(ld.endDate, '2099-11-10');
    assert.equal(ld.location.name, '광교 공연장');
    assert.equal(ld.location.address.streetAddress, '경기도 수원시 영통구 광교로 1');
    assert.equal(ld.eventStatus, 'https://schema.org/EventScheduled');
    assert.ok(!('organizer' in ld) && !('offers' in ld) && !('performer' in ld), '검증되지 않은 필드는 만들지 않는다');
    assert.equal(crumbs['@type'], 'BreadcrumbList');
    assert.equal(crumbs.itemListElement.at(-1).item, `${SITE}/events/${ID}`);

    const thinResponse = await fetch(`${origin}/events/${THIN_ID}`);
    assert.equal(thinResponse.status, 200);
    assert.equal(thinResponse.headers.get('x-robots-tag'), 'noindex');
    assert.match(meta(await thinResponse.text(), 'name', 'robots'), /^noindex/);
  });
});

test('비공개·미존재·잘못된 ID는 404, 대문자 ID는 정규 URL로 이동, DB 오류는 503이다', async () => {
  const drafted = createPublicEventsService({ publicClient: { from() { return {
    select() { return this; }, eq() { return this; }, in() { return this; },
    maybeSingle: async () => ({ data: { ...row, publication_status: 'draft' }, error: null }),
  }; } } });
  await withServer(drafted, async origin => {
    const response = await fetch(`${origin}/events/${ID}`);
    assert.equal(response.status, 404, 'draft 행사는 공개 페이지가 없다');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.ok(!(await response.text()).includes('광교 가을 연극'));
  });
  await withServer(fakeService([event]), async origin => {
    assert.equal((await fetch(`${origin}/events/99999999-9999-9999-9999-999999999999`)).status, 404);
    assert.equal((await fetch(`${origin}/events/not-a-uuid`)).status, 404);
    const upper = await fetch(`${origin}/events/ABCDEF01-1111-1111-1111-111111111111`, { redirect: 'manual' });
    assert.equal(upper.status, 301);
    assert.equal(upper.headers.get('location'), '/events/abcdef01-1111-1111-1111-111111111111');
    for (const path of ['/exhibitions/12345', '/shows/PF123456', '/no-such-page']) {
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 404, path);
      assert.match(await response.text(), /<meta name="robots" content="noindex, follow">/);
    }
  });
  await withServer(fakeService([], { fail: true }), async origin => {
    for (const path of [`/events/${ID}`, '/events']) {
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 503, path);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    }
  });
});

test('공개 행사 목록은 상세 페이지로 실제 링크를 제공하고 비어 있으면 색인하지 않는다', async () => {
  await withServer(fakeService([event, past]), async origin => {
    const response = await fetch(`${origin}/events`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes(`<a href="/events/${ID}">`));
    assert.ok(!html.includes(PAST_ID), '종료된 행사는 목록에서 제외');
    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}/events">`));
    assert.match(meta(html, 'name', 'robots'), /^index/);
  });
  await withServer(fakeService([]), async origin => {
    const response = await fetch(`${origin}/events`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  });
});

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

test('JSON-LD는 스크립트 종료 문자열을 이스케이프한다', async () => {
  await withServer(fakeService([{ ...event, synopsis: `${event.synopsis} </script><img src=x>` }]), async origin => {
    const html = await (await fetch(`${origin}/events/${ID}`)).text();
    const blocks = ldBlocks(html);
    assert.ok(blocks[0].description.includes('</script>'));
    assert.equal((html.match(/<\/script>/g) || []).length, 2);
  });
});

test('배포 SEO 검증 스크립트는 로컬 Express에서 모든 항목을 통과한다', async () => {
  const { verifySeo } = await import('../scripts/verify-seo.js');
  await withServer(fakeService([event, thin]), async origin => {
    const results = await verifySeo(origin);
    assert.deepEqual(results.filter(row => !row.passed), []);
    assert.ok(results.some(row => row.name === `사이트맵 URL /events/${ID}`));
  });
  await assert.rejects(verifySeo('https://user:pw@example.test/'), /인증정보/);
});

test('여러 날 이어지는 공연은 회차 정보 없이 Event 구조화 데이터를 넣지 않고 공식 링크·출처는 표시한다', async () => {
  const linked = mapPublicEvent({ ...row, id: RUN_ID, title: '장기 공연', start_date: '2099-11-01', end_date: '2099-12-31',
    details: { genre: '연극', official_url: 'https://example.org/official', source_name: '광교문화재단 공지' } });
  await withServer(fakeService([linked]), async origin => {
    const html = await (await fetch(`${origin}/events/${RUN_ID}`)).text();
    const blocks = ldBlocks(html);
    assert.deepEqual(blocks.map(block => block['@type']), ['BreadcrumbList']);
    assert.match(meta(html, 'name', 'robots'), /^index/, 'Event 마크업이 없어도 페이지 색인은 유지');
    assert.ok(html.includes('href="https://example.org/official"'));
    assert.ok(html.includes('출처: 광교문화재단 공지'));
  });
  assert.deepEqual(mapPublicEvent({ ...row, details: { official_url: 'javascript:alert(1)' } }).ticketLinks, []);
});
