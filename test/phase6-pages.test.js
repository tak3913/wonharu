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
