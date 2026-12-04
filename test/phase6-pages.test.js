import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createPublicEventsService, parseEventFilters } from '../lib/public-events.js';

const read = name => readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');
const shared = html => html.slice(html.indexOf('<!-- shared-modals:start -->'), html.indexOf('<!-- shared-modals:end -->'));

test('홈은 헤더·배너·4개 카테고리·확대 달력·이번 달 공연 순서이고 중복 검색·목록이 없다', async () => {
  const html = await read('culture-calendar.html');
  const order = ['class="site-header app-header"', 'class="hero hero-compact"', 'id="categoryBar"', 'id="calendar"', 'id="monthlyShows"'].map(marker => html.indexOf(marker));
  assert.ok(order.every(index => index > 0), '모든 영역이 있어야 한다');
  assert.deepEqual([...order].sort((a, b) => a - b), order, '요구된 순서');
  assert.equal((html.match(/data-category="/g) || []).length, 4);
  for (const category of ['festival', 'flea_market', 'street_performance', 'indoor_performance']) assert.ok(html.includes(`data-category="${category}"`));
  assert.ok(!html.includes('id="searchForm"') && !html.includes('id="eventListSection"') && !html.includes('id="recommendations"'), '메인에서 검색·찾기 목록 제거');
  assert.match(html, /<a href="\/explore"[^>]*>공연·전시 찾기<\/a>/);
  assert.match(html, /href="\/explore\?type=performance"/);
  assert.match(html, /<a href="\/calendar" id="calendarNav">내 달력<\/a>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
});

test('탐색 페이지는 고유 메타·검색·유형 탭·필터를 갖고 홈과 같은 모달·인증 영역을 공유한다', async () => {
  const [home, explore] = await Promise.all([read('culture-calendar.html'), read('explore.html')]);
  assert.match(explore, /<link rel="canonical" href="https:\/\/sailro\.vercel\.app\/explore">/);
  assert.match(explore, /<title>공연·전시 찾기 \|/);
  assert.match(explore, /<meta name="description" content="[^"]{30,}">/);
  assert.equal((explore.match(/<h1[\s>]/g) || []).length, 1);
  for (const id of ['searchForm', 'typeTabs', 'periodFilter', 'regionFilter', 'cityFilter', 'districtFilter', 'genreFilter', 'sortFilter', 'perfScrollTrack', 'loadMore']) assert.ok(explore.includes(`id="${id}"`), id);
  assert.deepEqual([...explore.matchAll(/data-event-region="([a-z]+)"/g)].map(match => match[1]), ['all', 'seoul', 'gyeonggi', 'incheon']);
  assert.deepEqual([...explore.matchAll(/data-type="([a-z_]+)"/g)].map(match => match[1]), ['all', 'performance', 'festival', 'flea_market', 'street_performance', 'indoor_performance', 'exhibition']);
  assert.ok(shared(home).length > 1000);
  assert.equal(shared(explore), shared(home), '모달 마크업은 두 페이지가 같아야 한다');
  for (const id of ['categoryModal', 'showDetailModal', 'saveEventModal', 'favoritesModal', 'authModal', 'dateModal', 'toast']) assert.ok(shared(home).includes(`id="${id}"`), id);
  assert.ok(explore.includes('<a href="/events">'), '서버 렌더링 공개 행사 목록으로 연결');
  const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  // /explore는 기능 플래그(eventSearch)를 거치도록 Express가 처리한다(세일로 검증, config/sailro.json).
  assert.deepEqual(vercel.rewrites, [{ source: '/calendar', destination: '/calendar.html' }]);
});

test('/explore와 /calendar 경로는 Express에서도 각 전용 페이지를 반환한다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  const previous = process.env.SAILRO_FLAGS;
  process.env.SAILRO_FLAGS = 'eventSearch:on'; // 세일로 검증 기간에는 기본으로 숨겨져 있다.
  try {
    await once(server, 'listening');
    for (const [path, id] of [['/explore', 'explorePage'], ['/calendar', 'calendarPage']]) {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.ok((await response.text()).includes(`id="${id}"`));
    }
  } finally {
    if (previous === undefined) delete process.env.SAILRO_FLAGS; else process.env.SAILRO_FLAGS = previous;
    await new Promise(resolve => server.close(resolve));
  }
});

test('카테고리 모달용 upcoming 조회는 종료되지 않은 게시 행사만 요청한다', async () => {
  assert.equal(parseEventFilters({ upcoming: '1', category: 'festival' }).upcoming, true);
  assert.equal(parseEventFilters({}).upcoming, false);
  const calls = [];
  const chain = { select() { return this; }, eq(...args) { calls.push(['eq', ...args]); return this; }, in() { return this; }, gte(...args) { calls.push(['gte', ...args]); return this; },
    lte() { return this; }, order() { return this; }, range() { return this; }, then(resolve) { resolve({ data: [], error: null, count: 0 }); } };
  await createPublicEventsService({ publicClient: { from: () => chain } }).list(parseEventFilters({ upcoming: '1', category: 'flea_market' }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  assert.ok(calls.some(call => call[0] === 'gte' && call[1] === 'end_date' && call[2] === today));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'category' && call[2] === 'flea_market'));
});

test('홈 스크립트는 저장 키·OAuth 복귀 키를 기존과 동일하게 유지한다', async () => {
  const [script, store] = await Promise.all([read('js/app.js'), read('js/calendar-store.js')]);
  for (const key of ["'duck-calendar:favorites:v1'", "'duck-calendar:oauth-view:v1'", ':user:${event.detail.userId}']) assert.ok(script.includes(key), key);
  assert.ok(store.includes("'duck-calendar:saved-events:v1'") && store.includes(':user:${userId}'));
  assert.ok(script.includes("addEventListener('duck-auth-changed'") && script.includes("addEventListener('duck-before-oauth'"));
});


test('내 달력 탭은 홈 이동 없이 전용 달력·일정 관리 화면으로 연결한다', async () => {
  const [home, explore, calendar] = await Promise.all([read('culture-calendar.html'), read('explore.html'), read('calendar.html')]);
  for (const html of [home, explore, calendar]) {
    assert.match(html, /href="\/calendar" id="calendarNav"/);
    assert.doesNotMatch(html, /href="\/#calendar"/);
  }
  assert.match(calendar, /data-page="calendar"/);
  assert.match(calendar, /id="calendarNav" aria-current="page"/);
  assert.equal((calendar.match(/<h1[\s>]/g) || []).length, 1);
  for (const id of ['calendarGrid', 'prevMonth', 'nextMonth', 'todayButton', 'dayPanelList', 'savedSchedule']) assert.ok(calendar.includes(`id="${id}"`), id);
  for (const id of ['monthlyShows', 'categoryBar', 'heroTitle']) assert.ok(!calendar.includes(`id="${id}"`), id);
  assert.equal(shared(calendar), shared(home));
});
