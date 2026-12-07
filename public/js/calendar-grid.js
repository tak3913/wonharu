export const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

export function calendarDates(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = year + '-' + String(month).padStart(2, '0') + '-';
  const dates = Array.from({ length: last }, (_, i) => prefix + String(i + 1).padStart(2, '0'));
  return [...Array(first).fill(null), ...dates, ...Array((7 - (first + last) % 7) % 7).fill(null)];
}

export const seoulDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

export function weekendRange(today = seoulDate()) {
  const date = new Date(today + 'T00:00:00Z');
  const weekday = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() + (weekday === 0 ? -1 : 6 - weekday));
  const from = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 1);
  return { from, to: date.toISOString().slice(0, 10) };
}
