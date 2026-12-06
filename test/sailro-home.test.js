import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeEntities, weekRange, weekendEvents } from '../lib/sailro-weekend.js';

const template = JSON.parse(await readFile(new URL('../data/courses/courses.json', import.meta.url), 'utf8')).courses;

test('이번 주 범위는 오늘부터 이번 일요일까지다', () => {
  assert.deepEqual(weekRange('2026-12-04'), { from: '2026-12-04', to: '2026-12-06' });
  assert.deepEqual(weekRange('2026-12-06'), { from: '2026-12-06', to: '2026-12-06' });
  assert.deepEqual(weekRange('2026-12-07'), { from: '2026-12-07', to: '2026-12-13' });
});

test('세 출처를 합쳐 동네·무료/유료·코스 수를 붙이고, 한 출처가 실패해도 나머지를 보여준다', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sailro-home-'));
  const file = path.join(dir, 'courses.json');
  const course = { ...structuredClone(template[0]), published: true, eventId: 'db:11111111-1111-4111-8111-111111111111', validUntil: '2026-12-06' };
  await writeFile(file, JSON.stringify({ courses: [course] }));
  const previous = process.env.SAILRO_COURSES_FILE;
  process.env.SAILRO_COURSES_FILE = file;
  try {
    const result = await weekendEvents({ today: '2026-12-04', sources: {
      database: async () => [
        { id: 'db:11111111-1111-4111-8111-111111111111', title: '성수 마켓', startDate: '2026.12.05', endDate: '2026.12.06', venue: '성수 광장', address: '서울특별시 성동구 성수동2가', price: '무료', posterUrl: 'https://example.com/a.jpg' },
        { id: 'db:22222222-2222-4222-8222-222222222222', title: '지난 행사', startDate: '2026.11.01', endDate: '2026.11.30', venue: 'x', address: '서울', price: '' },
      ],
      kopis: async () => [{ id: 'PF123456', title: '망원 소극장 공연', startDate: '2026.12.01', endDate: '2026.12.20', venue: '망원동 소극장', area: '서울특별시' }],
      culture: async () => { throw new Error('down'); },
    } });
    assert.equal(result.partial, true);
    assert.deepEqual(result.events.map(item => item.id), ['db:11111111-1111-4111-8111-111111111111', 'kopis:PF123456']);
    const [market, show] = result.events;
    assert.equal(market.hood, 'seongsu'); assert.equal(market.price, 'free'); assert.equal(market.courseCount, 1);
    assert.equal(market.href, '/events/11111111-1111-4111-8111-111111111111');
    assert.equal(show.hood, 'yeonnam-mangwon'); assert.equal(show.price, null); assert.equal(show.courseCount, 0);
    assert.equal(show.credit, 'KOPIS');
  } finally { if (previous === undefined) delete process.env.SAILRO_COURSES_FILE; else process.env.SAILRO_COURSES_FILE = previous; }
});

test('기존 세일로 홈은 브랜드 문구 아래 추천 항로 → 지역별 코스 → 이번 주 서울 행사 모음 순서다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try {
    const html = await (await fetch(`http://127.0.0.1:${server.address().port}/sailro`)).text();
    assert.match(html, /data-page="sailro-home"/);
    // 브랜드 기본 문구는 그대로 유지한다.
    assert.match(html, /<title>SAIL로 — 누군가의 항로, 나만의 모험\.<\/title>/);
    assert.match(html, /<h1>누군가의 항로, 나만의 모험\.<\/h1>/);
    assert.match(html, /class="sl-hero-sub">도시를 항해하는 새로운 방법</);
    assert.match(html, /class="sl-hero-description">다른 사람의 경험을 따라, 새로운 여행을 떠나보세요\.<\/p>/);
    assert.match(html, /id="sl-popular-title">추천 항로<\/h2>/);
    const order = ['id="sl-popular"', 'id="sl-region-courses"', 'id="sl-events"'].map(marker => html.indexOf(marker));
    assert.ok(order.every(index => index > 0)); assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.match(html, /이번 주 서울 행사 모음/);
    assert.match(html, /data-member-courses/);
    assert.match(html, /data-course-hoods/); assert.match(html, /data-event-hoods/);
  } finally { server.close(); }
});

test('코스 API는 운영 코스를 숏츠 재생 형식(장소 사진·좌표·메모)으로 주고 featured 순으로 정렬한다', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'sailro-courses-api-'));
  const file = path.join(dir, 'courses.json');
  const [a, b] = template.map(course => ({ ...structuredClone(course), published: true, validUntil: course.type === 'limited' ? '2099-12-31' : undefined }));
  await writeFile(file, JSON.stringify({ courses: [{ ...b, featured: 2 }, { ...a, featured: 1 }] }));
  const previous = process.env.SAILRO_COURSES_FILE;
  process.env.SAILRO_COURSES_FILE = file;
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try {
    const { courses } = await (await fetch(`http://127.0.0.1:${server.address().port}/api/sailro/courses`)).json();
    assert.deepEqual(courses.map(course => course.slug), [a.slug, b.slug]);
    const [first] = courses;
    assert.equal(first.experienceUrl, '/courses/' + a.slug);
    assert.equal(first.stops[0].note, a.stops[0].note);
    assert.equal(first.stops[0].latitude, a.stops[0].lat);
    assert.ok(first.stops[0].images.length >= 1);
  } finally { server.close(); if (previous === undefined) delete process.env.SAILRO_COURSES_FILE; else process.env.SAILRO_COURSES_FILE = previous; }
});
