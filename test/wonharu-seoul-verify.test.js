import assert from 'node:assert/strict';
import test from 'node:test';
import { correctCultureVenue, correctedOutsideSeoul, seoulCultureVenue } from '../lib/culture-venues.js';
import { compareUpcomingEvents, eventDayStatus, eventRangeStatus } from '../public/js/wonharu/event-days.js';
import { courseDay } from '../lib/wonharu-courses.js';

test('문화포털 제공처 주소 400748은 공식 전시장 주소로 정정되며 서울에서 제외된다', () => {
  const raw = {
    id: 'culture:400748', title: '[주오스트리아 한국문화원] Still/ Moving',
    venue: '강남문화재단', address: '서울특별시 강남구 선릉로 668 강남문화재단',
    area: '서울', latitude: 37.50, longitude: 127.04,
  };
  const corrected = correctCultureVenue(raw);
  assert.equal(corrected.organizerAddress, raw.address);
  assert.match(corrected.address, /Wien/);
  assert.equal(corrected.latitude, null);
  assert.equal(seoulCultureVenue(corrected), null);
  assert.equal(seoulCultureVenue({ ...raw, id: 'culture:1000' }), null);
  assert.equal(correctedOutsideSeoul('400748'), true);
  assert.equal(seoulCultureVenue({ title: '전시', venue: '강남문화재단', area: '서울', address: raw.address }), null);
  assert.equal(seoulCultureVenue({ title: '전시', venue: 'UNAW Gallery', area: '서울', address: '서울 종로구 다른길 1' }), null);
});

test('주말과 겹쳐도 양일 휴관이면 제외하며 미확인 운영일은 구분한다', () => {
  const event = { title: '전시', startDate: '2026-12-01', endDate: '2026-12-27' };
  const weekend = { from: '2026-12-12', to: '2026-12-13' };
  assert.equal(eventRangeStatus(event, weekend), 'unknown');
  assert.equal(eventRangeStatus({ ...event, closedWeekdays: [0, 6] }, weekend), 'closed');
  assert.equal(eventRangeStatus({ ...event, closedWeekdays: [0], openWeekdays: [6] }, weekend), 'open');
  assert.equal(eventDayStatus({ ...event, closedDates: [weekend.from] }, weekend.from), 'closed');
  const long = { ...event, title: '상설' };
  const short = { ...event, title: '주말 행사', startDate: weekend.from, endDate: weekend.to };
  assert.deepEqual([long, short].sort(compareUpcomingEvents), [short, long]);
});

test('대표 코스에는 1인 예산과 4개 방문 지점이 있다', () => {
  const day = courseDay('seongsu-forest-night-view', '2026-12-07');
  assert.equal(day.guide.budgetPerPerson, 35000);
  assert.equal(day.stops.filter(stop => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude)).length, 4);
});
