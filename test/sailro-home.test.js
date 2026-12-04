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

test('비로그인 홈 첫 화면은 이번 주말 행사 영역과 동네 필터, 새 제목·설명을 갖는다', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try {
    const html = await (await fetch(`http://127.0.0.1:${server.address().port}/`)).text();
    assert.match(html, /data-page="sailro-home"/);
    assert.match(html, /<title>이번 주말 서울 행사, 앞뒤 코스까지 한 번에 \| SAIL로<\/title>/);
    assert.match(html, /<meta name="description" content="이번 주 서울 행사와[^"]+">/);
    assert.match(html, /<h1>이번 주말 서울 행사,<br> 앞뒤 코스까지 한 번에.<\/h1>/);
    assert.match(html, /class="sl-hero-sub">누군가의 항로, 나만의 모험.</, '기존 문구는 작은 보조 문구로');
    assert.ok(html.indexOf('id="sl-events"') < html.indexOf('</main>'));
    assert.match(html, /data-hood="seongsu"[^>]*>성수</); assert.match(html, /data-hood="yeonnam-mangwon"[^>]*>연남·망원</);
    assert.match(html, /src="\/js\/sailro\/app.js"/);
  } finally { server.close(); }
});

test('외부 제목의 HTML 엔티티를 글자로 바꾼다', () => {
  assert.equal(decodeEntities('「산수&middot;격물」 &amp; 전시 &#8211; &#x2014;'), '「산수·격물」 & 전시 – —');
  assert.equal(decodeEntities('&unknown;'), '&unknown;');
});
