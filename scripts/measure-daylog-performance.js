// Measures page weight and load timing for the main DAYLOG screens on the isolated stack.
// Network timing on localhost is not representative of production; byte counts and request counts are.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(5, async ({ checks, origin, fixtures }) => {
  const { navigate, resize, login, evaluate, wait } = checks;
  const tokens = [...fixtures.keys()], ids = [...fixtures.values()].map(user => user.id);
  const call = (index, path, { method = 'GET', body, raw } = {}) => fetch(origin + '/api/daylog' + path, { method,
    headers: { Authorization: 'Bearer ' + tokens[index], ...(body ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': 'image/webp' } : {}) },
    body: raw || (body ? JSON.stringify(body) : undefined) }).then(response => response.json());
  const image = await readFile(new URL('../public/assets/daylog/forest.webp', import.meta.url));
  const course = randomUUID(), cover = randomUUID(), voyage = randomUUID(), photo = randomUUID();
  await call(0, `/images/${course}/${cover}`, { method: 'PUT', raw: image });
  const saved = await call(0, '/mine/' + course, { method: 'PUT', body: { revision: 0, publish: true, data: { title: '성능 측정 코스', description: '측정용', region: 'seongsu',
    themes: ['date'], tags: [], cover: `${ids[0]}/${course}/${cover}.webp`, images: [],
    stops: [1, 2, 3].map(index => ({ name: '장소 ' + index, kind: '산책', address: '서울 성동구 성수동', stayMinutes: 30, images: [] })) } } });
  await call(1, '/voyages', { method: 'POST', body: { id: voyage, courseId: course } });
  let detail = await call(1, `/voyages/${voyage}/stops/1/photos/${photo}`, { method: 'PUT', raw: image });
  for (const stop of detail.stops) detail = await call(1, `/voyages/${voyage}/stops/${stop.position}`, { method: 'PUT', body: { revision: stop.revision, write: randomUUID(), status: 'visited', note: '', locate: false } });
  detail = await call(1, `/voyages/${voyage}/status`, { method: 'PUT', body: { revision: detail.revision, write: randomUUID(), status: 'completed' } });
  await call(1, `/voyages/${voyage}/journal`, { method: 'PUT', body: { revision: 0, write: randomUUID(), title: '측정 일지', introduction: '', cover: photo, published: true } });

  const pages = [
    ['메인', '/', 'main .hero'], ['탐험', '/discover', '#course-results'], ['코스 상세', '/courses/' + saved.slug, '.place-list'],
    ['커뮤니티', '/community', '.feed-card'], ['항해일지', '/journals/' + voyage, '.voyage-page'],
    ['코스 제작', '/create-course?new=1', '[data-field=title]'], ['항해(완료)', '/voyages/' + voyage, '.voyage-panel'],
    ['마이로그', '/my-log?tab=journals', '.log-list'], ['조선소', '/shipyard', '#shipyard-form'], ['탐험 도감', '/collection', '.stamp-grid'],
  ];
  const results = [];
  await resize(390, 860);
  await navigate('/', 'main');
  await login(1);
  for (const [name, path, selector] of pages) {
    await navigate(path, selector);
    await wait(() => evaluate('document.readyState === "complete"'), name);
    await new Promise(resolve => setTimeout(resolve, 600));
    results.push({ name, path: path.replace(/[0-9a-f-]{36}|[a-z0-9-]{20,}/g, ':id'), ...await evaluate(`(() => {
      const entries = performance.getEntriesByType('resource');
      const sum = filter => entries.filter(filter).reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0);
      const nav = performance.getEntriesByType('navigation')[0];
      return { requests: entries.length + 1, totalKB: Math.round((sum(() => true) + (nav.transferSize || 0)) / 1024),
        scriptKB: Math.round(sum(entry => entry.initiatorType === 'script' || /\\.js(\\?|$)/.test(entry.name)) / 1024),
        imageKB: Math.round(sum(entry => entry.initiatorType === 'img' || /\\.(webp|png|jpe?g|svg)(\\?|$)/.test(entry.name)) / 1024),
        apiRequests: entries.filter(entry => entry.name.includes('/api/')).length,
        domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd) };
    })()`) });
  }
  console.table(results);
  await writeFile(new URL('../docs/daylog-phase5/performance.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
});
