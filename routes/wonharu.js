import express, { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { daylogResult, requireUser, serviceClient } from '../lib/supabase.js';
import { eventDayStatus, eventSessions } from '../public/js/wonharu/event-days.js';
import { monthRange } from '../lib/date-range.js';
import { seoulEvent, seoulEvents, validEvent } from '../lib/wonharu-events.js';
import { validWebp } from '../lib/daylog-image.js';
import { fileTypes, parseDay, rowRange, sampleById, storagePath, validId } from '../lib/wonharu.js';
import { attachmentsFor, matchesWeeknight, stopsToFollow, themes, validDate, VIDEO_LIMIT, widenRange } from '../public/js/wonharu/model.js';

export const wonharuApi = Router();
const bucket = 'wonharu-media';
const json = express.json({ limit: '40kb' });
const fields = 'id,owner,title,introduction,location,category,visibility,hide_location,calendar_date,source_day,cover,stops,revision,day_kind,range_start,range_end';
const prefix = '/api/daylog/wonharu';
const messages = {
  400: '일정과 미디어를 확인해주세요.',
  403: '이용이 제한된 계정이에요. 문의하기에서 확인해주세요.',
  404: '공개된 하루를 찾을 수 없어요.',
  409: '다른 곳에서 먼저 저장한 변경이 있어요. 보관함에서 최신 일정표를 열어주세요.',
  413: '영상은 3MB 이하의 짧은 클립으로 추가해주세요.',
  429: '요청이 많아요. 잠시 뒤 다시 시도해주세요.',
  503: '하루에 연결하지 못했어요. 잠시 후 다시 시도해주세요.',
};
const fail = (res, status) => res.status(status).json({ error: messages[status] });
const route = operation => async (req, res) => {
  res.set('Cache-Control', 'no-store').vary('Authorization');
  const db = serviceClient();
  if (!db) return fail(res, 503);
  try {
    await operation(req, res, db, db.storage.from(bucket));
  } catch (error) {
    return fail(res, messages[error.status] ? error.status : 503);
  }
};

const allowWrite = (db, owner, action) => daylogResult(db.rpc('wonharu_write_budget', { p_owner: owner, p_action: action }));

const lookup = (db, id, owner) => {
  if (!validId(id)) return null;
  let query = db.from('wonharu_days').select(fields).eq('id', id);
  query = owner ? query.or('visibility.eq.public,visibility.eq.unlisted,owner.eq.' + owner) : query.in('visibility', ['public', 'unlisted']);
  return daylogResult(query.maybeSingle());
};

const mediaSlots = day => [
  ...day.stops.flatMap(stop => attachmentsFor(stop).map(({ id, ...media }) => ({ id, media }))),
  ...(day.cover ? [{ id: 'cover', media: day.cover }] : []),
];

function forSharedView(row) {
  if (!row.hide_location) return row;
  return {
    ...row,
    location: '',
    source_day: null,
    stops: row.stops.map(({ place, latitude, longitude, event, transit, ...stop }) => {
      const movement = transit && { mode: transit.mode, minutes: transit.minutes };
      return { ...stop, ...(movement?.mode || movement?.minutes != null ? { transit: movement } : {}) };
    }),
  };
}

async function present(record, storage, { ownerView = false, editing = false } = {}) {
  const row = ownerView ? record : forSharedView(record);
  const { id, title, introduction, location, category, visibility, stops, cover, revision } = row;
  const urls = new Map();
  if (visibility === 'private') {
    const paths = mediaSlots(row).map(slot => storagePath(row.owner, id, slot.id, slot.media));
    if (paths.length) {
      const signed = await daylogResult(storage.createSignedUrls(paths, 900));
      for (const item of signed) if (item.signedUrl) urls.set(item.path, item.signedUrl);
    }
  }
  const attachment = (slot, media) => {
    if (!media) return null;
    const url = visibility !== 'private'
      ? `${prefix}/days/${id}/media/${slot}?v=${revision}`
      : urls.get(storagePath(row.owner, id, slot, media));
    if (editing) return { ...media, url: url || null };
    return url ? { type: media.type, url } : null;
  };
  return {
    id, title, introduction, location, category, visibility, date: row.calendar_date, source: row.source_day, range: rowRange(row),
    cover: attachment('cover', cover),
    stops: stops.map(({ media, attachments, ...stop }) => {
      const visible = attachmentsFor({ id: stop.id, media, attachments }).flatMap(({ id, ...item }) => {
        const value = attachment(id, item);
        return value ? [{ id, ...value }] : [];
      });
      return { ...stop, media: visible[0] ?? null, attachments: visible };
    }),
    ...(editing ? { revision, kind: row.day_kind, hideLocation: row.hide_location } : {}),
  };
}

wonharuApi.get('/feed', route(async (req, res, db, storage) => {
  const { theme, q, region, maxMinutes, evening } = req.query;
  if (evening !== undefined && evening !== '1') return fail(res, 400);
  if (theme !== undefined && (typeof theme !== 'string' || !Object.hasOwn(themes, theme))) return fail(res, 400);
  if (q !== undefined && (typeof q !== 'string' || q.length > 72)) return fail(res, 400);
  if (region !== undefined && (typeof region !== 'string' || region.length > 80)) return fail(res, 400);
  if (maxMinutes !== undefined && (typeof maxMinutes !== 'string' || !/^\d{1,4}$/.test(maxMinutes)
    || Number(maxMinutes) < 1 || Number(maxMinutes) > 1440)) return fail(res, 400);
  let query = db.from('wonharu_days').select(fields).eq('visibility', 'public');
  const pattern = value => '%' + value.replace(/[\\%_*]/g, char => '\\' + char) + '%';
  if (q?.trim()) query = query.ilike('title', pattern(q.trim()));
  if (region?.trim()) query = query.eq('hide_location', false).ilike('location', pattern(region.trim()));
  if (maxMinutes !== undefined) query = query.lte('duration_minutes', Number(maxMinutes));
  if (theme) query = query.eq('category', theme);
  query = query.order('created_at', { ascending: false }).order('id');
  const rows = [];
  if (!evening) rows.push(...await daylogResult(query.limit(30)));
  else {
    for (let offset = 0; rows.length < 30; offset += 100) {
      const page = await daylogResult(query.range(offset, offset + 99));
      rows.push(...page.filter(row => matchesWeeknight(row.stops, row.calendar_date)));
      if (page.length < 100) break;
    }
  }
  res.json(await Promise.all(rows.slice(0, 30).map(row => present(row, storage))));
}));

wonharuApi.get('/popular', route(async (_req, res, db, storage) => {
  const rows = await daylogResult(db.rpc('wonharu_popular_days'));
  res.json(await Promise.all(rows.map(async ({ day, interest_count }) => ({
    ...await present(day, storage), interestCount: interest_count,
  }))));
}));

wonharuApi.get('/days/:id/media/:stop', route(async (req, res, db, storage) => {
  const row = await lookup(db, req.params.id);
  const slot = row && mediaSlots(row).find(slot => slot.id === req.params.stop);
  if (!slot) return fail(res, 404);
  const { signedUrl } = await daylogResult(storage.createSignedUrl(storagePath(row.owner, row.id, slot.id, slot.media), 900));
  res.redirect(302, signedUrl);
}));

const getDay = owner => route(async (req, res, db, storage) => {
  const row = await lookup(db, req.params.id, owner ? req.user.id : undefined);
  if (!row) return fail(res, 404);
  const viewerOwns = owner && row.owner === req.user.id;
  const day = await present(row, storage, { ownerView: viewerOwns });
  res.json(owner ? { ...day, viewerOwns } : day);
});
// 샘플과 운영자 추천 코스는 DB 없이 바로 돌려준다.
wonharuApi.get('/days/:id', (req, res, next) => {
  const builtin = sampleById(req.params.id);
  if (!builtin) return next();
  res.set('Cache-Control', 'public, max-age=60, s-maxage=600').json(builtin);
}, getDay(false));
wonharuApi.get('/mine/:id', requireUser, getDay(true));
const ownDay = (db, owner, id) => db.from('wonharu_days').select(fields).eq('id', id).eq('owner', owner);
function stableId(...parts) {
  const bytes = createHash('sha256').update(JSON.stringify(parts)).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

wonharuApi.put('/days/:source/follow/:date', requireUser, route(async (req, res, db) => {
  const { source, date } = req.params;
  const builtin = sampleById(source);
  if ((!builtin && !validId(source)) || !validDate(date)) return fail(res, 400);
  const owner = req.user.id;
  const id = stableId('wonharu-follow', owner, source, date);
  const existing = await daylogResult(ownDay(db, owner, id).maybeSingle());
  if (existing) return res.json({ id });
  const original = builtin || await lookup(db, source);
  if (!original) return fail(res, 404);
  if (builtin?.availableFrom && (date < builtin.availableFrom || date > builtin.until)) {
    return res.status(400).json({ error: '전시 기간 안에서 날짜를 선택해 주세요.' });
  }

  await allowWrite(db, owner, 'save');
  const { title, location, category, stops } = forSharedView(original);
  const copied = parseDay({ title, location, category, date, source, visibility: 'private', range: rowRange(original), stops: stopsToFollow(stops, randomUUID) });
  if (!copied) return fail(res, 400);
  const { error } = await db.from('wonharu_days').insert({ id, owner, ...copied, day_kind: 'plan', revision: 1 });
  if (error) {
    if (error.code !== '23505') await daylogResult(Promise.resolve({ error }));
    const concurrent = await daylogResult(ownDay(db, owner, id).maybeSingle());
    if (!concurrent) return fail(res, 409);
  }
  res.json({ id });
}));

const calendarFields = 'id,title,calendar_date,day_kind,visibility';
const calendarQuery = (db, owner) => db.from('wonharu_days').select(calendarFields).eq('owner', owner);
wonharuApi.get('/calendar', requireUser, route(async (req, res, db) => {
  const { month } = req.query;
  if (typeof month !== 'string' || !validDate(month + '-01')) return fail(res, 400);
  const { from, to } = monthRange(month);
  const days = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const page = await daylogResult(calendarQuery(db, req.user.id).gte('calendar_date', from).lte('calendar_date', to)
      .order('calendar_date').order('id').range(offset, offset + pageSize - 1));
    days.push(...page);
    if (page.length < pageSize) break;
  }
  res.json(days.map(({ calendar_date: date, day_kind: kind, ...day }) => ({ ...day, date, kind })));
}));

const eventsRoute = operation => async (req, res) => {
  try {
    const result = await operation(req, res);
    if (result && !res.headersSent) {
      res.set('Cache-Control', result.partial ? 'public, max-age=30' : 'public, max-age=60, s-maxage=300').json(result);
    }
  } catch { return fail(res, 503); }
};

wonharuApi.get('/seoul-events', eventsRoute((req, res) => {
  const { date, weekend } = req.query;
  if ((date !== undefined && !validDate(date)) || (weekend !== undefined && (weekend !== '1' || date))) return fail(res, 400);
  return seoulEvents(date, weekend === '1');
}));

wonharuApi.get('/seoul-events/:source/:id', eventsRoute(async (req, res) => {
  const { date } = req.query;
  if (date !== undefined && !validDate(date)) return fail(res, 400);
  const event = await seoulEvent(req.params.source, req.params.id, date);
  return event || res.status(404).json({ error: '서울에서 열리는 행사로 확인되지 않았어요.' });
}));

wonharuApi.put('/calendar/:date/events/:source/:id', requireUser, json, route(async (req, res, db) => {
  const { date, source, id: sourceId } = req.params;
  const { dayId, createSeparate = false, allowPublic = false, start, end } = req.body || {};
  if (!validDate(date) || !validEvent(source, sourceId) || (dayId != null && !validId(dayId)) ||
      typeof createSeparate !== 'boolean' || typeof allowPublic !== 'boolean' || (createSeparate && dayId) ||
      !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || start >= end) {
    return res.status(400).json({ error: '방문 날짜와 시작·종료 시간을 확인해주세요.' });
  }

  const owner = req.user.id;
  const id = dayId || (createSeparate
    ? stableId('wonharu-calendar-separate-day', owner, date, source, sourceId, start, end)
    : stableId('wonharu-calendar-day', owner, date));
  const stopId = stableId('wonharu-calendar-event', id, source, sourceId, start, end);
  const read = () => daylogResult(ownDay(db, owner, id).maybeSingle());
  let current = await read();
  if ((dayId && !current) || (current && current.calendar_date !== date)) return fail(res, 404);
  if (current?.stops.some(stop => stop.id === stopId)) return res.json({ id, stopId });

  const event = await seoulEvent(source, sourceId, date);
  if (!event) return fail(res, 404);
  if (date < event.startDate || date > event.endDate) {
    return res.status(400).json({ error: '행사 개최 기간 안에서 방문 날짜를 선택해주세요.' });
  }
  if (eventDayStatus(event, date) === 'closed') {
    return res.status(400).json({ error: '확인된 휴관일이에요. 다른 날짜를 선택해주세요.' });
  }

  const sessions = eventSessions(event, date);
  if (sessions.length && !sessions.some(time => {
    const [hour, minute] = time.split(':').map(Number);
    return start === hour * 60 + minute;
  })) return res.status(400).json({ error: '확인된 회차의 시작 시각을 선택해주세요.' });

  const title = event.title.slice(0, 48);
  const place = event.place.slice(0, 80);
  const slot = { id: stopId, title, place, start, end, latitude: event.latitude, longitude: event.longitude, media: null };
  const provenance = { source, id: sourceId, startDate: event.startDate, endDate: event.endDate, url: event.links[0]?.url ?? null };
  await allowWrite(db, owner, 'save');
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((dayId && !current) || (current && current.calendar_date !== date)) return fail(res, 404);
    if (current?.stops.some(stop => stop.id === stopId)) return res.json({ id, stopId });
    if (current && current.visibility !== 'private' && !allowPublic) {
      return res.status(409).json({ error: '다른 사람이 볼 수 있는 일정표예요. 날짜를 다시 골라 확인해주세요.' });
    }
    if (current?.stops.some(stop => stop.start < end && start < stop.end)) {
      return res.status(409).json({ error: '기존 일정과 방문 시간이 겹쳐요. 다른 시간을 선택해주세요.' });
    }
    const originalStops = current?.stops || [];
    const next = parseDay({
      title: current?.title || event.title.slice(0, 72), introduction: current?.introduction, location: current?.location ?? place,
      category: current?.category || 'everyday', visibility: current?.visibility || 'private', hideLocation: current?.hide_location ?? false,
      date, source: current?.source_day, cover: current?.cover, stops: [...originalStops, slot],
      range: current ? widenRange(rowRange(current), [...originalStops, slot]) : null,
    });
    if (!next) return res.status(400).json({ error: '이 일정표에 행사를 추가할 수 없어요. 일정 칸 수를 확인해주세요.' });
    const stops = [...originalStops, { ...next.stops.find(stop => stop.id === stopId), event: provenance }].sort((a, b) => a.start - b.start);

    if (current) {
      const updated = await daylogResult(db.from('wonharu_days').update({ stops, range_start: next.range_start, range_end: next.range_end, revision: current.revision + 1 })
        .eq('id', id).eq('owner', owner).eq('calendar_date', date).eq('revision', current.revision).select('id').maybeSingle());
      if (updated) return res.json({ id, stopId });
    } else {
      const { error } = await db.from('wonharu_days').insert({ id, owner, ...next, stops, day_kind: 'plan', revision: 1 });
      if (!error) return res.json({ id, stopId });
      if (error.code !== '23505') await daylogResult(Promise.resolve({ error }));
    }
    current = await read();
  }
  if (current?.stops.some(stop => stop.id === stopId)) return res.json({ id, stopId });
  return fail(res, 409);
}));

wonharuApi.get('/edit/:id', requireUser, route(async (req, res, db, storage) => {
  if (!validId(req.params.id)) return fail(res, 404);
  const row = await daylogResult(ownDay(db, req.user.id, req.params.id).maybeSingle());
  if (!row) return fail(res, 404);
  res.json(await present(row, storage, { ownerView: true, editing: true }));
}));

wonharuApi.get('/library', requireUser, route(async (req, res, db, storage) => {
  const owner = req.user.id;
  const [mine, reactions] = await Promise.all([
    daylogResult(db.from('wonharu_days').select(fields).eq('owner', owner).order('created_at', { ascending: false }).limit(60)),
    daylogResult(db.from('wonharu_reactions').select('day_key,kind').eq('owner', owner).order('created_at', { ascending: false }).limit(300)),
  ]);
  const saved = reactions.filter(row => row.kind === 'bookmark').slice(0, 60);
  const ids = saved.map(row => row.day_key).filter(validId);
  const sharedDays = ids.length ? await daylogResult(db.from('wonharu_days').select(fields).in('id', ids).in('visibility', ['public', 'unlisted'])) : [];
  const known = new Map(await Promise.all(sharedDays.map(async row => [row.id, await present(row, storage)])));
  res.json({
    mine: await Promise.all(mine.map(row => present(row, storage, { ownerView: true }))),
    saved: saved.map(row => sampleById(row.day_key) || known.get(row.day_key)).filter(Boolean),
  });
}));

wonharuApi.get('/reactions', requireUser, route(async (req, res, db) => {
  res.json(await daylogResult(db.from('wonharu_reactions').select('day_key,kind').eq('owner', req.user.id).limit(300)));
}));
wonharuApi.put('/days/:id/reaction', requireUser, json, route(async (req, res, db) => {
  const { id } = req.params;
  const { kind, active } = req.body || {};
  if (!['like', 'bookmark'].includes(kind) || typeof active !== 'boolean') return fail(res, 400);
  if (active && !sampleById(id) && !await lookup(db, id)) return fail(res, 404);
  if (!sampleById(id) && !validId(id)) return fail(res, 404);
  const table = db.from('wonharu_reactions');
  const owner = req.user.id;
  await allowWrite(db, owner, 'reaction');
  await daylogResult(active
    ? table.upsert({ owner, day_key: id, kind }, { onConflict: 'owner,day_key,kind', ignoreDuplicates: true })
    : table.delete().eq('owner', owner).eq('day_key', id).eq('kind', kind));
  res.status(204).end();
}));

function videoHeader(body, type) {
  if (!Buffer.isBuffer(body) || body.length < 16) return false;
  if (type === 'video/mp4') return body.toString('ascii', 4, 8) === 'ftyp' && body.readUInt32BE(0) >= 16 && body.readUInt32BE(0) <= body.length;
  return body.readUInt32BE(0) === 0x1a45dfa3 && body.subarray(0, 128).includes(Buffer.from('webm'));
}

wonharuApi.put('/uploads/:id/:stop', requireUser, express.raw({ type: fileTypes, limit: VIDEO_LIMIT }), route(async (req, res, db, storage) => {
  const { id, stop } = req.params;
  const type = req.get('content-type');
  if (!validId(id) || !fileTypes.includes(type) || (stop === 'cover' ? type !== 'image/webp' : !validId(stop))) return fail(res, 400);
  if (!(type === 'image/webp' ? validWebp(req.body) : videoHeader(req.body, type))) return fail(res, 400);
  await allowWrite(db, req.user.id, 'upload');
  const key = createHash('sha256').update(req.body).digest('hex');
  const path = storagePath(req.user.id, id, stop, { type, key });
  const { error } = await storage.upload(path, req.body, { contentType: type, cacheControl: '0', upsert: false });
  if (error) await daylogResult(storage.info(path));
  res.json({ type, key });
}));

wonharuApi.put('/days/:id', requireUser, json, route(async (req, res, db, storage) => {
  const { id } = req.params;
  const day = parseDay(req.body);
  const revision = req.body?.revision ?? 0;
  if (!validId(id) || !day || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647) return fail(res, 400);
  const owner = req.user.id;
  const current = await daylogResult(ownDay(db, owner, id).maybeSingle());
  if (req.body.hideLocation === undefined && current) day.hide_location = current.hide_location;
  const kind = req.body?.kind;
  if (req.body?.recordComplete === true && (!current || kind !== 'record' ||
    day.calendar_date !== current.calendar_date || day.visibility !== current.visibility || day.hide_location !== current.hide_location)) return fail(res, 400);
  if (kind !== undefined && kind !== null && !['plan', 'record'].includes(kind)) return fail(res, 400);
  day.day_kind = kind === undefined ? current?.day_kind ?? null : kind;
  const eventByStop = new Map((current?.stops || []).map(stop => [stop.id, stop.event]));
  for (const stop of day.stops) {
    const sourceEvent = eventByStop.get(stop.id);
    if (sourceEvent) stop.event = sourceEvent;
  }
  const nextRevision = revision + 1;
  const record = { id, owner, ...day, revision: nextRevision };
  if (isDeepStrictEqual(current, record)) return res.json({ id, revision: nextRevision });
  if ((current?.revision ?? 0) !== revision) return fail(res, 409);
  if (current && current.source_day !== day.source_day) return fail(res, 400);
  if (!current && day.source_day && !sampleById(day.source_day) && !await lookup(db, day.source_day)) return fail(res, 404);

  await allowWrite(db, owner, 'save');
  const files = await Promise.all(mediaSlots(day).map(slot => storage.info(storagePath(owner, id, slot.id, slot.media))));
  if (files.some(file => file.error)) return fail(res, 400);

  let saved;
  if (current) {
    saved = await daylogResult(db.from('wonharu_days').update({ ...day, revision: nextRevision })
      .eq('id', id).eq('owner', owner).eq('revision', revision).select('id').maybeSingle());
  } else {
    const { error } = await db.from('wonharu_days').insert(record);
    if (error && error.code !== '23505') await daylogResult(Promise.resolve({ error }));
    saved = !error;
  }
  if (!saved) {
    const existing = await daylogResult(ownDay(db, owner, id).maybeSingle());
    if (!isDeepStrictEqual(existing, record)) return fail(res, 409);
  }
  res.json({ id, revision: nextRevision });
}));

wonharuApi.use((error, _req, res, next) => {
  if (error.status === 413 || error.status === 400) return fail(res, error.status);
  next(error);
});
