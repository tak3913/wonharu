import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { parseDay } from '../lib/wonharu.js';
import { point, sector } from '../public/js/wonharu/art.js';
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

test('홈과 공개 샘플은 원하루로 열리고 기존 성수 코스의 주소는 계속 열린다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const home = await fetch(origin);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<title>원하루 — 동그라미로 보는 하루<\/title>/);
    const sample = await fetch(origin + '/day/seongsu-saturday');
    assert.equal(sample.status, 200);
    assert.match(await sample.text(), /성수에서 보낸 토요일 · 원하루/);
    const legacy = await fetch(origin + '/courses/seongsu-yeonmujang-walk');
    assert.equal(legacy.status, 200);
    assert.match(await legacy.text(), /data-sl-story/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
