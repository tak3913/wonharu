import { validDate } from './model.js';

export const weekdayLabels = ['일', '월', '화', '수', '목', '금', '토'];

const sessionGroups = /([일월화수목금토])(?:요일)?\s*\(\s*((?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[,·/]\s*(?:[01]?\d|2[0-3]):[0-5]\d)*)\s*\)/g;
const performance = event => ['performance', 'indoor_performance', 'street_performance'].includes(event.category);
const clock = value => value.padStart(5, '0');

function sessionsByWeekday(event) {
  if (!performance(event) || !event.schedule) return null;
  const groups = [...event.schedule.matchAll(sessionGroups)];
  if (!groups.length || event.schedule.replace(sessionGroups, '').replace(/[\s,·/]/g, '')) return null;
  const days = new Map();
  for (const [, day, times] of groups) {
    const key = weekdayLabels.indexOf(day);
    days.set(key, [...new Set([...(days.get(key) || []), ...times.split(/[,·/]/).map(value => clock(value.trim()))])].sort());
  }
  return days;
}

export function eventVisitLabel(event) {
  if (sessionsByWeekday(event)?.size) return '회차 선택';
  return performance(event) ? '회차는 공식 안내에서 확인' : '방문 시간 직접 입력';
}

export function eventSessions(event, date) {
  if (eventDayStatus(event, date) === 'closed') return [];
  return sessionsByWeekday(event)?.get(new Date(date + 'T00:00:00Z').getUTCDay()) || [];
}

export function ticketKind(price) {
  const label = String(price || '').trim();
  if (/(?:[1-9][\d,]*\s*원|유료)/.test(label)) return 'paid';
  if (/^(?:(?:관람료|입장료|입장|관람|전석)\s*[:：]?\s*)?(?:무료(?:입장|관람)?|0\s*원)(?:\s*\(.*\))?$/.test(label)) return 'free';
  return 'unknown';
}

export const ticketLabels = { free: '무료', paid: '유료', unknown: '요금 미확인' };

export const compareEventDates = (a, b) => a.startDate.localeCompare(b.startDate)
  || a.endDate.localeCompare(b.endDate) || a.title.localeCompare(b.title, 'ko');

export function weekendPicks(events, range) {
  const categories = ['festival', 'flea_market', 'exhibition'];
  return events.filter(event => categories.includes(event.category) && eventRangeStatus(event, range) === 'open')
    .sort((a, b) => Number(Boolean(b.editorialPriority)) - Number(Boolean(a.editorialPriority))
      || Number(ticketKind(b.price) === 'free') - Number(ticketKind(a.price) === 'free')
      || categories.indexOf(a.category) - categories.indexOf(b.category) || compareUpcomingEvents(a, b));
}

function scheduleWeekdays(event) {
  const schedule = event.schedule || '';
  if (/^(?:매일|연중무휴)\s+(?:[01]?\d|2[0-3]):[0-5]\d/.test(schedule)) return [0, 1, 2, 3, 4, 5, 6];
  const range = schedule.match(/^([일월화수목금토])(?:요일)?\s*[~–-]\s*([일월화수목금토])(?:요일)?\s+(?:[01]?\d|2[0-3]):[0-5]\d\s*[~–-]\s*(?:[01]?\d|2[0-4]):[0-5]\d$/);
  if (!range) return null;
  const first = weekdayLabels.indexOf(range[1]), end = weekdayLabels.indexOf(range[2]);
  return Array.from({ length: (end - first + 7) % 7 + 1 }, (_, i) => (first + i) % 7);
}

export function eventDayStatus(event, date) {
  if (!validDate(date) || date < event.startDate || date > event.endDate) return 'closed';
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  if (event.closedDates?.includes(date)) return 'closed';
  if (event.openDates?.includes(date)) return 'open';
  if (event.closedWeekdays?.includes(day)) return 'closed';
  if (event.openWeekdays?.length) return event.openWeekdays.includes(day) ? 'open' : 'closed';
  const sessions = sessionsByWeekday(event);
  if (sessions) return sessions.has(day) ? 'open' : 'closed';
  if (event.startDate === event.endDate && /(?:[01]?\d|2[0-3]):[0-5]\d/.test(event.schedule || '')) return 'open';
  const weekdays = scheduleWeekdays(event);
  return weekdays ? weekdays.includes(day) ? 'open' : 'closed' : 'unknown';
}

export function eventRangeStatus(event, range) {
  let unknown = false;
  const first = event.startDate > range.from ? event.startDate : range.from;
  const last = event.endDate < range.to ? event.endDate : range.to;
  for (let time = Date.parse(first); time <= Date.parse(last); time += 86400000) {
    const status = eventDayStatus(event, new Date(time).toISOString().slice(0, 10));
    if (status === 'open') return status;
    unknown ||= status === 'unknown';
  }
  return unknown ? 'unknown' : 'closed';
}

export function compareUpcomingEvents(a, b) {
  const duration = event => Date.parse(event.endDate) - Date.parse(event.startDate);
  const short = event => duration(event) <= 86400000;
  return Number(short(b)) - Number(short(a)) || a.endDate.localeCompare(b.endDate)
    || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title, 'ko');
}
