import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { courseMapSvg } from '../lib/sailro-views.js';

const template = JSON.parse(await readFile(new URL('../data/courses/courses.json', import.meta.url), 'utf8')).courses;
async function serve(courses, fn) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sailro-page-'));
  const file = path.join(dir, 'courses.json');
  await writeFile(file, JSON.stringify({ courses }));
  const previous = process.env.SAILRO_COURSES_FILE;
  process.env.SAILRO_COURSES_FILE = file;
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); if (previous === undefined) delete process.env.SAILRO_COURSES_FILE; else process.env.SAILRO_COURSES_FILE = previous; }
}

test('코스 상세는 제목·행사 → 요약 → 시간표 → 지도 → 장소 카드 → 하단 고정 버튼 순서로 서버에서 렌더링된다', async () => {
  const course = { ...structuredClone(template[0]), slug: 'order-check', published: true, validUntil: '2099-12-31' };
  await serve([course], async base => {
    const html = await (await fetch(base + '/courses/order-check')).text();
    const markers = ['class="sl-event-line"', '<h1>', 'class="sl-summary"', 'class="sl-timetable"', 'class="sl-map"', 'class="sl-stops"', 'class="sl-sticky"'].map(marker => html.indexOf(marker));
    assert.ok(markers.every(index => index > 0), markers.join(','));
    assert.deepEqual([...markers].sort((a, b) => a - b), markers);
    assert.match(html, /총 <strong>4시간<\/strong>/); assert.match(html, /1인 <strong>약 3.2만원<\/strong>/); assert.match(html, /장소 <strong>3곳<\/strong>/);
    assert.match(html, /<time>12:00<\/time><span>점심<\/span><small>예시 파스타집<\/small>/);
    assert.match(html, /카카오에서 영업시간 보기/); assert.match(html, /네이버에서 영업시간 보기/);
    assert.match(html, /12월 3일 확인/); assert.match(html, /대체 장소: <a/); assert.match(html, /다음 장소까지 도보 8분/);
    assert.match(html, /data-sl-save>날짜 정해서 저장/); assert.match(html, /data-sl-share>카톡으로 보내기/);
    assert.ok(!html.includes('data-course-story'), '미리보기 애니메이션 버튼이 없다');
    assert.match(html, /data-page="sailro-course"/);
  });
});

test('지도는 번호 핀, 핀 사이 연결선, 구간 도보 시간을 그린다(좌표가 없어도 동작)', () => {
  const svg = courseMapSvg(template[0].stops);
  assert.equal((svg.match(/class="sl-map-pin"/g) || []).length, 3);
  assert.equal((svg.match(/class="sl-map-line"/g) || []).length, 2);
  assert.match(svg, /도보 8분/); assert.match(svg, /도보 12분/);
  const plain = courseMapSvg(template[0].stops.map(({ lat, lng, ...stop }) => stop));
  assert.equal((plain.match(/class="sl-map-pin"/g) || []).length, 3);
});

test('종료된 기간 한정 코스도 공유 링크는 열리고 종료 안내와 함께 저장 버튼이 꺼진다', async () => {
  const course = { ...structuredClone(template[0]), slug: 'ended-check', published: true, validUntil: '2020-01-01' };
  await serve([course], async base => {
    const response = await fetch(base + '/courses/ended-check');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /행사가 끝난 코스예요/);
    assert.match(html, /data-sl-save disabled/);
  });
});
