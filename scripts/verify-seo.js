// Read-only SEO check for a deployed origin: npm run verify:seo -- https://sailro.vercel.app
import { pathToFileURL } from 'node:url';

const META = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1] || null;
const CANONICAL = html => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] || null;
const LD = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));

export async function verifySeo(origin, { fetcher = fetch, maxDetails = 20 } = {}) {
  const base = new URL(origin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('경로·인증정보가 없는 서비스 origin을 입력해주세요.');
  }
  const results = [];
  const get = path => fetcher(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(35000) });
  async function check(name, run) {
    try { const detail = await run(); results.push({ name, passed: true, ...(detail ? { detail } : {}) }); }
    catch (error) { results.push({ name, passed: false, reason: error.message }); }
  }
  const expect = (condition, message) => { if (!condition) throw new Error(message); };

  await check('홈 HTTP 200·메타·canonical·JSON-LD', async () => {
    const response = await get('/');
    expect(response.status === 200, `HTTP ${response.status}`);
    const html = await response.text();
    expect(/<html lang="ko">/.test(html), 'lang="ko" 없음');
    expect(/<title>(원하루 —|SAIL로 —|이번 주말 서울 행사, 앞뒤 코스까지 한 번에 \| SAIL로|누군가의 데이트 코스를 숏츠처럼)/.test(html), 'title 불일치');
    expect(META(html, 'name', 'description'), 'description 없음');
    expect(CANONICAL(html)?.startsWith('https://'), 'canonical 없음');
    expect(META(html, 'property', 'og:image'), 'og:image 없음');
    expect(META(html, 'name', 'twitter:card') === 'summary_large_image', 'twitter:card 없음');
    expect(!/noindex/.test(META(html, 'name', 'robots') || '') && !/noindex/.test(response.headers.get('x-robots-tag') || ''), '홈이 noindex');
    LD(html);
    return CANONICAL(html);
  });
  await check('OG 이미지·favicon HTTP 200', async () => {
    for (const path of ['/assets/brand/share.jpg', '/favicon.ico', '/favicon.svg']) expect((await get(path)).status === 200, `${path} 실패`);
  });
  await check('공연·전시 찾기 /explore HTTP 200·canonical (세일로 검증 중 숨김이면 홈 302)', async () => {
    const response = await get('/explore');
    // 세일로 검증 기간에는 eventSearch 플래그가 꺼져 홈으로 보낸다(config/sailro.json).
    if (response.status === 302 && response.headers.get('location') === '/') return;
    expect(response.status === 200, `HTTP ${response.status}`);
    const html = await response.text();
    expect(CANONICAL(html)?.endsWith('/explore'), 'canonical 불일치');
    expect(/<title>공연·전시 찾기/.test(html), 'title 없음');
  });
  await check('robots.txt HTTP 200·사이트맵 안내', async () => {
    const response = await get('/robots.txt');
    expect(response.status === 200, `HTTP ${response.status}`);
    const text = await response.text();
    expect(/^Sitemap: https:\/\/\S+\/sitemap\.xml$/m.test(text), 'Sitemap 줄 없음');
    expect(/Disallow: \/api\/auth\//.test(text), '인증 API 제외 없음');
    expect(!/Disallow: \/admin\.html/.test(text), 'admin.html을 차단하면 noindex를 읽을 수 없음');
  });
  let urls = [];
  await check('sitemap.xml HTTP 200·XML', async () => {
    const response = await get('/sitemap.xml');
    expect(response.status === 200, `HTTP ${response.status}`);
    expect(/xml/.test(response.headers.get('content-type') || ''), 'XML 아님');
    const xml = await response.text();
    expect(xml.includes('<urlset'), 'urlset 없음');
    urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].replaceAll('&amp;', '&'));
    expect(urls.length >= 1, 'URL 없음');
    return `${urls.length}개 URL`;
  });
  const details = urls.filter(url => new URL(url).pathname.startsWith('/events/')).slice(0, maxDetails);
  for (const url of urls.filter(url => new URL(url).pathname === '/events').concat(details)) {
    const path = new URL(url).pathname;
    await check(`사이트맵 URL ${path}`, async () => {
      const response = await get(path);
      expect(response.status === 200, `HTTP ${response.status}`);
      const html = await response.text();
      expect(CANONICAL(html) === url, `canonical 불일치: ${CANONICAL(html)}`);
      expect(!/noindex/.test(META(html, 'name', 'robots') || ''), 'noindex 페이지가 사이트맵에 있음');
      if (path !== '/events') {
        const blocks = LD(html);
        expect(blocks.some(block => block['@type'] === 'BreadcrumbList'), 'BreadcrumbList 없음');
        const event = blocks.find(block => /Event|Festival/.test(block['@type']));
        if (event) expect(event.name && event.startDate && event.location?.name, 'Event JSON-LD 필수값 없음');
      }
    });
  }
  if (!details.length) results.push({ name: '공개 상세 페이지', passed: true, detail: '사이트맵에 게시 행사 없음 - 상세 200 검사 보류' });
  await check('미존재 상세 페이지 HTTP 404·noindex', async () => {
    const response = await get('/events/00000000-0000-0000-0000-000000000000');
    expect(response.status === 404, `HTTP ${response.status}`);
    expect(/noindex/.test(response.headers.get('x-robots-tag') || ''), 'noindex 헤더 없음');
  });
  await check('관리자·콜백 noindex', async () => {
    for (const path of ['/admin.html', '/auth-callback.html']) {
      const response = await get(path);
      expect(response.status === 200 && /noindex/.test(META(await response.text(), 'name', 'robots') || ''), `${path} noindex 없음`);
    }
  });
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const origin = process.argv[2] || 'https://sailro.vercel.app';
  const results = await verifySeo(origin);
  const passed = results.filter(row => row.passed).length;
  console.log(JSON.stringify({ origin, passed, total: results.length, results }, null, 2));
  process.exitCode = passed === results.length ? 0 : 1;
}
