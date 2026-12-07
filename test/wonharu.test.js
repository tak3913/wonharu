import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { calendarDates } from '../public/js/calendar-grid.js';
import { parseDay } from '../lib/wonharu.js';
import { drawRange, overlaps } from '../public/js/wonharu/dial-editor.js';
import { dial, point, sector } from '../public/js/wonharu/art.js';
import { minuteAt, samples, stopsToFollow, themeFor } from '../public/js/wonharu/model.js';

test('원형 시간표는 실제 시각을 위쪽 00시부터 시계 방향으로 표시한다', () => {
  assert.deepEqual([0, 360, 720, 1080].map(minute => point(minute).map(Math.round)),
    [[180, 34], [326, 180], [180, 326], [34, 180]]);
  assert.equal((sector(0, 1440).match(/ A /g) || []).length, 2);
  assert.equal(minuteAt('24:00'), 1440);
  assert.equal(minuteAt('24:30'), NaN);
  assert.deepEqual(samples[0].stops.map(stop => [stop.start, stop.title]),
    [[840, '전시'], [960, '카페'], [1020, '산책'], [1080, '저녁']]);
});

test('작성한 하루는 시간순으로 저장하고 겹치는 시각과 외부 미디어 경로를 거부한다', () => {
  const first = { id: randomUUID(), title: '전시', start: 900, end: 960 };
  const second = { id: randomUUID(), title: '카페', start: 960, end: 1440 };
  const day = { title: '기록', category: 'everyday', visibility: 'private', stops: [second, first] };
  assert.deepEqual(parseDay(day).stops.map(stop => stop.id), [first.id, second.id]);
  assert.equal(parseDay({ ...day, stops: [first, { ...second, start: 950 }] }), null);
  assert.equal(parseDay({ ...day, stops: [{ ...first, media: { type: 'image/webp', url: 'https://example.com/photo' } }] }), null);
});

test('하루는 링크 공유와 장소 숨김을 저장하며 이전 요청에는 장소 숨김이 꺼져 있다', () => {
  const day = { title: '나의 하루', category: 'everyday', visibility: 'unlisted',
    stops: [{ id: randomUUID(), title: '산책', start: 540, end: 600 }] };
  assert.equal(parseDay(day).visibility, 'unlisted');
  assert.equal(parseDay(day).hide_location, false);
  assert.equal(parseDay({ ...day, hideLocation: true }).hide_location, true);
  assert.equal(parseDay({ ...day, hideLocation: 'true' }), null);
  assert.equal(parseDay({ ...day, visibility: 'unknown' }), null);
  assert.equal(parseDay({ ...day, visibility: ['unlisted'] }), null);
});

test('따라 할 일정에는 새 식별자와 원본의 시간·장소만 들어가며, 테마별 꾸미기는 검증된다', () => {
  const source = samples.find(day => day.id === 'dog-day');
  const imported = stopsToFollow(source.stops, randomUUID);
  assert.equal(imported.length, 3);
  assert.deepEqual(imported.map(({ start, place }) => [start, place]), source.stops.map(({ start, place }) => [start, place]));
  assert.ok(imported.every(stop => !stop.media && !source.stops.some(original => original.id === stop.id)));
  assert.ok(source.cover && source.stops.every(stop => stop.media.url.startsWith('/assets/')));
  const stop = { ...imported[0], color: 2, doodle: 'paw' };
  const day = { title: '따라 하기', date: '2026-12-20', category: 'dog', visibility: 'private', source: source.id, stops: [stop] };
  assert.equal(parseDay(day).calendar_date, '2026-12-20');
  assert.equal(parseDay(day).source_day, source.id);
  assert.equal(parseDay(day).stops[0].doodle, 'paw');
  assert.equal(themeFor('dog').palette[2][0], '하늘');
  assert.equal(parseDay({ ...day, date: '2026-02-30' }), null);
  assert.equal(parseDay({ ...day, category: 'date' }), null);
  assert.equal(parseDay({ ...day, cover: { type: 'video/webm', key: 'a'.repeat(64) } }), null);
});

test('원에서 그린 범위와 드래그한 일정 끝은 15분 단위로 맞추고 자정과 겹침을 처리한다', () => {
  const stop = { id: 'existing', start: 540, end: 660 };
  assert.deepEqual(drawRange(801, -83), { start: 720, end: 795 });
  assert.deepEqual(drawRange(1380, 95), { start: 1380, end: 1440 });
  assert.deepEqual(drawRange(660, 23, stop, 'end'), { start: 540, end: 690 });
  assert.deepEqual(drawRange(2, -90, { start: 0, end: 2 }, 'start'), { start: 0, end: 2 });
  assert.equal(overlaps([stop], { start: 660, end: 690 }), false);
  assert.equal(overlaps([stop], { start: 525, end: 550 }), true);
  assert.equal(overlaps([stop], { start: 540, end: 690 }, stop.id), false);
});

test('한 칸의 사진·영상은 고유 저장 ID와 순서를 유지하고 기존 단일 미디어도 읽을 수 있다', () => {
  const first = { id: randomUUID(), type: 'image/webp', key: 'a'.repeat(64) };
  const clip = { id: randomUUID(), type: 'video/webm', key: 'b'.repeat(64) };
  const stop = { id: randomUUID(), title: '카페', start: 540, end: 660 };
  const day = { title: '하루', category: 'everyday', visibility: 'private' };
  const parse = stops => parseDay({ ...day, stops });
  assert.deepEqual(parse([{ ...stop, attachments: [first, clip] }]).stops[0].attachments, [first, clip]);
  assert.equal(parse([{ ...stop, attachments: [first, first] }]), null);
  assert.equal(parse([{ ...stop, media: first, attachments: [clip] }]), null);
  assert.deepEqual(parse([{ ...stop, media: first }]).stops[0].media, { type: first.type, key: first.key });
});

test('원형 칸은 최근 첨부를 자기 경계 전체에 채우고 영상 프레임이 없으면 색연필 배경을 쓴다', () => {
  const photo = '/assets/wonharu/cafe.jpg';
  const video = '/media/test.webm';
  const frame = 'data:image/webp;base64,ABC123';
  const stops = [
    { id: 'photo', start: 840, end: 960, title: '카페', attachments: [
      { type: 'image/jpeg', url: '/older.jpg' }, { type: 'image/jpeg', url: photo },
    ] },
    { id: 'video', start: 960, end: 1020, title: '영상', media: { type: 'video/webm', url: video } },
  ];
  const rendered = dial(stops, { interactive: true, showMedia: true, videoFrames: new Map([[video, frame]]) });
  assert.match(rendered, /data-stop="photo"[\s\S]*<clipPath id="dial\d+-photo-0"><path d="M 180 180[\s\S]*<image class="dial-media" href="\/assets\/wonharu\/cafe.jpg"[^>]+width="\d{2,}" height="\d{2,}"[^>]*[\s\S]*preserveAspectRatio="xMidYMid slice" clip-path="url\(#dial\d+-photo-0\)"/);
  assert.match(rendered, /data-stop="video"[\s\S]*href="data:image\/webp;base64,ABC123"/);
  assert.doesNotMatch(rendered, /older\.jpg/);
  assert.doesNotMatch(dial([stops[1]], { showMedia: true }), /<image/);
});

test('공개 하루 소개와 등록한 위치를 저장하며 따라 하기에는 일정과 좌표만 가져온다', () => {
  const id = randomUUID();
  const media = { type: 'image/webp', key: 'c'.repeat(64) };
  const original = {
    id, title: '서울숲 산책', place: '서울숲', start: 720, end: 825,
    latitude: 37.5444, longitude: 127.0374, media,
  };
  const day = { title: '성수 원하루', introduction: '  서울숲과 카페를 걸어서 만나요.  ', category: 'date', visibility: 'public', stops: [original] };
  assert.equal(parseDay(day).introduction, '서울숲과 카페를 걸어서 만나요.');
  assert.equal(parseDay(day).stops[0].longitude, 127.0374);
  assert.equal(parseDay({ ...day, introduction: '가'.repeat(141) }), null);
  assert.equal(parseDay({ ...day, stops: [{ ...original, latitude: null }] }), null);
  assert.equal(parseDay({ ...day, stops: [{ ...original, longitude: 200 }] }), null);
  const [copy] = stopsToFollow([original], randomUUID);
  assert.notEqual(copy.id, id);
  assert.equal(copy.longitude, original.longitude);
  assert.equal(copy.media, null);
});

test('홈과 공개 샘플·추천 코스는 원하루로 열리고, 예전 세일로·덕질달력 주소는 원하루 화면으로 옮겨 간다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /<title>원하루 — 동그라미로 보는 하루<\/title>/);
    assert.match(html, /href="\/my-calendar"/);
    assert.match(html, /id="wonharu-courses"/);
    assert.doesNotMatch(html, /SAIL로|세일로/);
    for (const [path, screen] of [['/my-calendar?date=2026-12-12', 'calendar'],
      ['/seoul-events', 'events'], ['/seoul-events/culture/501', 'event']]) {
      const page = await fetch(origin + path);
      assert.equal(page.status, 200);
      assert.ok((await page.text()).includes('data-screen="' + screen + '"'));
    }
    const sample = await fetch(origin + '/day/seongsu-saturday');
    assert.match(await sample.text(), /성수에서 보낸 토요일 · 원하루/);
    const course = await fetch(origin + '/day/seongsu-yeonmujang-walk');
    const courseHtml = await course.text();
    assert.match(courseHtml, /연무장길 빵·편집숍·창고 카페 · 원하루/);
    assert.match(courseHtml, /<meta name="robots" content="index, follow">/);
    const api = await (await fetch(origin + '/api/daylog/wonharu/days/seongsu-yeonmujang-walk')).json();
    assert.equal(api.official, true);
    assert.ok(api.stops[1].transit.minutes > 0 && api.stops[0].review);
    const moves = [['/courses/seongsu-yeonmujang-walk', '/day/seongsu-yeonmujang-walk'], ['/trip/mangwon-market-river-sunset', '/day/mangwon-market-river-sunset'],
      ['/courses/unknown', '/'], ['/sailro', '/'], ['/discover', '/'], ['/community/reports', '/'], ['/journals/abc', '/'], ['/shipyard', '/'],
      ['/my-log', '/library'], ['/create-course', '/draw'], ['/plans', '/my-calendar'], ['/calendar', '/my-calendar'], ['/explore', '/seoul-events'],
      ['/events', '/seoul-events'], ['/community-policy', '/terms'], ['/?detail=abc', '/'], ['/culture-calendar.html', '/']];
    for (const [from, to] of moves) {
      const response = await fetch(origin + from, { redirect: 'manual' });
      assert.equal(response.status, 301, from);
      assert.equal(response.headers.get('location'), to, from);
    }
    for (const path of ['/login', '/signup', '/settings', '/terms', '/privacy', '/location', '/contact', '/welcome']) {
      const page = await (await fetch(origin + path)).text();
      assert.match(page, /· 원하루<\/title>/, path);
      assert.doesNotMatch(page, /SAIL로|세일로|항해|탐험가/, path);
    }
    const missing = await fetch(origin + '/no-such-page');
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /원하루/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
test('두 달력의 월 격자는 일요일부터 토요일까지 실제 날짜를 배치한다', () => {
  const cells = calendarDates(2026, 12);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.indexOf('2026-12-12') % 7, 6);
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(calendarDates(2028, 2).filter(Boolean).at(-1), '2028-02-29');
});

test('시간대 원형표는 정한 시작 시각을 위쪽에 두고 끝 시각까지 한 바퀴로 그린다', async () => {
  const { scale } = await import('../public/js/wonharu/art.js');
  const { fitRange, time, validRange, widenRange } = await import('../public/js/wonharu/model.js');
  const angle = scale({ start: 600, end: 1200 });
  assert.deepEqual([600, 750, 900, 1200].map(angle), [0, 90, 180, 360]);
  const svg = dial([{ id: 'a', title: '전시', start: 660, end: 780 }, { id: 'b', title: '카페', start: 800, end: 860, transit: { mode: 'walk', minutes: 7 } }],
    { category: 'date', range: { start: 600, end: 1200 } });
  assert.match(svg, /20:00 눈금 끝/);
  assert.match(svg, /10:00 시작/);
  assert.match(svg, /도보 7분/);
  assert.deepEqual(fitRange([{ start: 690, end: 765 }, { start: 1050, end: 1140 }]), { start: 660, end: 1140 });
  assert.deepEqual(fitRange([{ start: 600, end: 660 }]), { start: 600, end: 780 });
  assert.equal(validRange({ start: 600, end: 700 }), false);
  assert.equal(validRange({ start: 1200, end: 1560 }), true);
  assert.equal(time(1500), '01:00');
  assert.equal(time(1440), '24:00');
  assert.deepEqual(widenRange({ start: 600, end: 1200 }, [{ start: 1230, end: 1290 }]), { start: 600, end: 1320 });
  assert.equal(widenRange(null, []), null);
  assert.deepEqual(drawRange(700, 1000, null, undefined, { start: 600, end: 1200 }), { start: 705, end: 1200 });
});

test('원 범위 밖 일정은 거부하고, 자정을 넘는 원과 그림일기 이동 정보를 저장한다', () => {
  const day = { title: '밤 데이트', category: 'date', visibility: 'private', range: { start: 1200, end: 1560 } };
  const late = { id: randomUUID(), title: '야경', start: 1380, end: 1500, review: '바람이 차요', transit: { mode: 'taxi', minutes: 15, note: ' 정문 앞 ' } };
  const parsed = parseDay({ ...day, stops: [late] });
  assert.deepEqual([parsed.range_start, parsed.range_end], [1200, 1560]);
  assert.deepEqual(parsed.stops[0].transit, { mode: 'taxi', minutes: 15, note: '정문 앞' });
  assert.equal(parsed.stops[0].review, '바람이 차요');
  assert.equal(parseDay({ ...day, stops: [{ ...late, start: 1100 }] }), null);
  assert.equal(parseDay({ ...day, range: { start: 600, end: 700 }, stops: [late] }), null);
  assert.equal(parseDay({ ...day, stops: [{ ...late, transit: { mode: 'rocket' } }] }), null);
  assert.equal(parseDay({ ...day, stops: [{ ...late, review: 'ㄱ'.repeat(61) }] }), null);
  const legacy = parseDay({ title: '예전', category: 'everyday', visibility: 'private', stops: [{ id: randomUUID(), title: '잠', start: 0, end: 420, transit: {} }] });
  assert.deepEqual([legacy.range_start, legacy.range_end], [null, null]);
  assert.equal('transit' in legacy.stops[0], false);
  assert.equal(parseDay({ title: '예전', category: 'everyday', visibility: 'private', stops: [{ id: randomUUID(), title: '늦게', start: 1400, end: 1500 }] }), null);
});
