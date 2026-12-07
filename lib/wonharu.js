import { attachmentsFor, DAY_MINUTES, hasLocation, INTRO_LIMIT, MAX_DAY_MEDIA, MAX_STOP_MEDIA, MAX_STOPS, ordered, REVIEW_LIMIT, samples, themeFor, themes, TRANSIT_NOTE_LIMIT, transitModes, validDate, validRange, visibilityLabels } from '../public/js/wonharu/model.js';
import { uuidPattern } from '../public/js/daylog/config.js';
import { courseDay } from './wonharu-courses.js';

export const fileTypes = ['image/webp', 'video/mp4', 'video/webm'];
// 샘플 하루와 운영자 추천 코스(/day/<slug>)는 DB 없이 바로 열린다.
export const sampleById = id => samples.find(day => day.id === id) || courseDay(id);
export const validId = value => typeof value === 'string' && uuidPattern.test(value) && value === value.toLowerCase();
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
// 이동: 수단은 정해진 값, 분은 0~600, 메모는 60자까지. 값이 하나도 없으면 저장하지 않는다.
function cleanTransit(value) {
  if (value == null) return undefined;
  if (typeof value !== 'object') return null;
  const { mode = null, minutes = null } = value;
  const note = clean(value.note ?? '', TRANSIT_NOTE_LIMIT);
  if ((mode !== null && !Object.hasOwn(transitModes, mode)) || note === null
      || (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 600))) return null;
  if (mode === null && minutes === null && !note) return undefined;
  return { ...(mode ? { mode } : {}), ...(minutes !== null ? { minutes } : {}), ...(note ? { note } : {}) };
}
// 행의 range_start·range_end를 화면용 range로.
export const rowRange = row => row?.range_start != null && row?.range_end != null
  ? { start: row.range_start, end: row.range_end } : validRange(row?.range) ? row.range : null;
const cleanMedia = (media, types) => types.includes(media?.type) && digest(media.key) ? { type: media.type, key: media.key } : null;

export function parseDay(body) {
  const title = clean(body?.title, 72);
  const location = clean(body?.location ?? '', 80);
  const introduction = clean(body?.introduction ?? '', INTRO_LIMIT);
  const { category, visibility, stops, date = null, source = null, hideLocation = false } = body || {};
  const cover = cleanMedia(body?.cover, ['image/webp']);
  const range = body?.range ?? null;
  if (range !== null && !validRange(range)) return null;
  const limits = range || { start: 0, end: DAY_MINUTES };
  if (!title || location === null || introduction === null || typeof category !== 'string' || !Object.hasOwn(themes, category)
      || typeof visibility !== 'string' || !Object.hasOwn(visibilityLabels, visibility) || typeof hideLocation !== 'boolean'
      || (date !== null && !validDate(date))
      || (source !== null && !validId(source) && !sampleById(source)) || (body?.cover != null && !cover)
      || !Array.isArray(stops) || stops.length < 1 || stops.length > MAX_STOPS) return null;

  const theme = themeFor(category);
  const cleanStops = stops.map(stop => {
    const title = clean(stop?.title, 48);
    const place = clean(stop?.place ?? '', 80);
    const { id, start, end, media, attachments, color, doodle, latitude, longitude } = stop || {};
    const review = clean(stop?.review ?? '', REVIEW_LIMIT);
    const transit = cleanTransit(stop?.transit);
    const attachment = cleanMedia(media, fileTypes);
    const located = hasLocation(stop);
    const coordinates = located ? { latitude, longitude } : {};
    if (!validId(id) || !title || place === null || !Number.isInteger(start) || !Number.isInteger(end)
        || start < limits.start || end > limits.end || start >= end || (media != null && !attachment)
        || review === null || transit === null
        || (color != null && (!Number.isInteger(color) || !theme.palette[color]))
        || (doodle != null && !theme.stickers.includes(doodle))
        || (!located && (latitude != null || longitude != null))) return null;

    let mediaFields = { media: attachment };
    if (attachments !== undefined) {
      if (media != null || !Array.isArray(attachments) || attachments.length > MAX_STOP_MEDIA) return null;
      const parsed = attachments.map(item => {
        const value = cleanMedia(item, fileTypes);
        return value && validId(item.id) ? { id: item.id, ...value } : null;
      });
      if (parsed.includes(null)) return null;
      mediaFields = { attachments: parsed };
    }

    return { id, start, end, title, place, ...coordinates, ...mediaFields, ...(color != null ? { color } : {}), ...(doodle ? { doodle } : {}),
      ...(review ? { review } : {}), ...(transit ? { transit } : {}) };
  });
  if (cleanStops.includes(null) || new Set(cleanStops.map(stop => stop.id)).size !== cleanStops.length) return null;
  const mediaIds = cleanStops.flatMap(stop => attachmentsFor(stop).map(item => item.id));
  if (mediaIds.length > MAX_DAY_MEDIA || new Set(mediaIds).size !== mediaIds.length) return null;
  const sorted = ordered(cleanStops);
  if (sorted.some((stop, i) => i && sorted[i - 1].end > stop.start)) return null;
  return { title, introduction, location, category, visibility, hide_location: hideLocation, calendar_date: date, source_day: source, cover, stops: sorted,
    range_start: range?.start ?? null, range_end: range?.end ?? null };
}

export const storagePath = (owner, day, stop, media) =>
  `${owner}/${day}/${stop}/${media.key}.${media.type.split('/')[1]}`;
