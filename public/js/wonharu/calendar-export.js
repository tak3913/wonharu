import { validDate } from './model.js';

const lineBreak = '\r\n';
const text = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, char => '\\' + char);
const timestamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const encoder = new TextEncoder();

function fold(line) {
  let bytes = 0, result = '';
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += lineBreak + ' ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

export function dayCalendarFile(day, now = new Date()) {
  if (!validDate(day.date)) return null;
  // Asia/Seoul has a UTC+09:00 offset for supported schedule dates.
  const midnight = Date.parse(day.date + 'T00:00:00+09:00');
  const at = minute => timestamp(new Date(midnight + minute * 60000));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wonharu//My Day//KO', 'CALSCALE:GREGORIAN'];
  for (const stop of day.stops) {
    lines.push('BEGIN:VEVENT', 'UID:' + text(day.id + '-' + stop.id + '@wonharu.vercel.app'), 'DTSTAMP:' + timestamp(now),
      'DTSTART:' + at(stop.start), 'DTEND:' + at(stop.end), 'SUMMARY:' + text(stop.title), 'DESCRIPTION:' + text(day.title));
    if (stop.place) lines.push('LOCATION:' + text(stop.place));
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join(lineBreak) + lineBreak;
}

export function downloadCalendar(day) {
  const content = dayCalendarFile(day);
  if (!content) return;
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (day.title.replace(/[\\/:*?"<>|]/g, '-') || '원하루') + '.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
