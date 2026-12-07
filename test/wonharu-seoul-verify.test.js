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

test('회차가 있는 공연은 요일에 맞는 회차와 요금을 표시한다', async () => {
  const { eventDayStatus, eventSessions, ticketKind } = await import('../public/js/wonharu/event-days.js');
  const performance = { category: 'performance', startDate: '2026-12-07', endDate: '2026-12-13', schedule: '월요일(19:30), 토요일(14:00, 18:00)' };
  assert.deepEqual(eventSessions(performance, '2026-12-12'), ['14:00', '18:00']);
  assert.equal(eventDayStatus(performance, '2026-12-13'), 'closed');
  assert.equal(ticketKind('전석무료'), 'free');
  assert.equal(ticketKind('성인 10,000원, 어린이 무료'), 'paid');
  assert.equal(ticketKind('공식 안내에서 확인'), 'unknown');
});

test('주말 추천에는 운영이 확인된 축제만 올라가고 예시 기록은 토요일에 놓인다', async () => {
  const { weekendPicks } = await import('../public/js/wonharu/event-days.js');
  const { calendarExampleDate } = await import('../public/js/wonharu/calendar.js');
  const festival = { title: '축제', category: 'festival', startDate: '2026-12-11', endDate: '2027-01-31', schedule: '매일 18:00–23:00', price: '무료' };
  const closed = { ...festival, title: '주말 휴관', closedWeekdays: [0, 6] };
  const later = { ...festival, title: '다음 주', startDate: '2026-12-18' };
  assert.deepEqual(weekendPicks([closed, later, festival], { from: '2026-12-12', to: '2026-12-13' }), [festival]);
  assert.equal(calendarExampleDate('2026-12-07'), '2026-12-05');
});

test('캘린더 파일은 서울 시간과 자정을 넘긴 날짜를 보존하고 외부 줄을 이스케이프한다', async () => {
  const { dayCalendarFile } = await import('../public/js/wonharu/calendar-export.js');
  const ics = dayCalendarFile({ id: 'test', title: '친구랑, 산책', date: '2026-12-12',
    stops: [{ id: 'visit', title: '첫 줄\n두 번째 줄', place: '광화문; 청계천', start: 1410, end: 1470 }] },
  new Date('2026-12-07T00:00:00Z'));
  assert.match(ics, /DTSTART:20261212T143000Z\r\nDTEND:20261212T153000Z/);
  assert.ok(ics.includes('SUMMARY:첫 줄\\n두 번째 줄\r\n'));
  assert.ok(ics.includes('LOCATION:광화문\\; 청계천\r\n'));
});

test('친구 코스와 평일 저녁 필터는 일정 시각과 날짜를 사용한다', async () => {
  const { matchesWeeknight } = await import('../public/js/wonharu/model.js');
  const day = courseDay('yeouido-after-work-walk', '2026-12-07');
  assert.equal(day.category, 'friends');
  assert.equal(matchesWeeknight(day.stops, '2026-12-09'), true);
  assert.equal(matchesWeeknight(day.stops, '2026-12-12'), false);
  assert.equal(courseDay('seongsu-winter-indoor', '2026-12-07').stops[2].end, 960);
});
