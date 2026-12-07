import { validDate } from './model.js';

export const weekdayLabels = ['일', '월', '화', '수', '목', '금', '토'];

export function eventDayStatus(event, date) {
  if (!validDate(date) || date < event.startDate || date > event.endDate) return 'closed';
  const day = new Date(date + 'T00:00:00Z').getUTCDay();
  if (event.closedDates?.includes(date) || event.closedWeekdays?.includes(day)) return 'closed';
  if (event.openWeekdays?.length) return event.openWeekdays.includes(day) ? 'open' : 'closed';
  return 'unknown';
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
