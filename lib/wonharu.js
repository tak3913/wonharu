import { attachmentsFor, hasLocation, INTRO_LIMIT, MAX_DAY_MEDIA, MAX_STOP_MEDIA, MAX_STOPS, ordered, samples, themeFor, themes, validDate } from '../public/js/wonharu/model.js';
import { uuidPattern } from '../public/js/daylog/config.js';

export const fileTypes = ['image/webp', 'video/mp4', 'video/webm'];
export const sampleById = id => samples.find(day => day.id === id);
export const validId = value => typeof value === 'string' && uuidPattern.test(value) && value === value.toLowerCase();
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
const cleanMedia = (media, types) => types.includes(media?.type) && digest(media.key) ? { type: media.type, key: media.key } : null;

export function parseDay(body) {
  const title = clean(body?.title, 72);
  const location = clean(body?.location ?? '', 80);
  const introduction = clean(body?.introduction ?? '', INTRO_LIMIT);
  const { category, visibility, stops, date = null, source = null } = body || {};
  const cover = cleanMedia(body?.cover, ['image/webp']);
  if (!title || location === null || introduction === null || typeof category !== 'string' || !Object.hasOwn(themes, category)
      || !['private', 'public'].includes(visibility) || (date !== null && !validDate(date))
      || (source !== null && !validId(source) && !sampleById(source)) || (body?.cover != null && !cover)
      || !Array.isArray(stops) || stops.length < 1 || stops.length > MAX_STOPS) return null;

  const theme = themeFor(category);
  const cleanStops = stops.map(stop => {
    const title = clean(stop?.title, 48);
    const place = clean(stop?.place ?? '', 80);
    const { id, start, end, media, attachments, color, doodle, latitude, longitude } = stop || {};
    const attachment = cleanMedia(media, fileTypes);
    const located = hasLocation(stop);
    const coordinates = located ? { latitude, longitude } : {};
    if (!validId(id) || !title || place === null || !Number.isInteger(start) || !Number.isInteger(end)
        || start < 0 || end > 1440 || start >= end || (media != null && !attachment)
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

    return { id, start, end, title, place, ...coordinates, ...mediaFields, ...(color != null ? { color } : {}), ...(doodle ? { doodle } : {}) };
  });
  if (cleanStops.includes(null) || new Set(cleanStops.map(stop => stop.id)).size !== cleanStops.length) return null;
  const mediaIds = cleanStops.flatMap(stop => attachmentsFor(stop).map(item => item.id));
  if (mediaIds.length > MAX_DAY_MEDIA || new Set(mediaIds).size !== mediaIds.length) return null;
  const sorted = ordered(cleanStops);
  if (sorted.some((stop, i) => i && sorted[i - 1].end > stop.start)) return null;
  return { title, introduction, location, category, visibility, calendar_date: date, source_day: source, cover, stops: sorted };
}

export const storagePath = (owner, day, stop, media) =>
  `${owner}/${day}/${stop}/${media.key}.${media.type.split('/')[1]}`;
