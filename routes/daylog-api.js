import { permitsRecommendationDate, recommendation, recommendationDates } from '../lib/sailro-recommendations.js';
import express, { Router } from 'express';
import { requireUser, supabaseFor, serviceClient, daylogResult as db } from '../lib/supabase.js';
import { categories, demoCourses, regions } from '../lib/daylog-catalog.js';
import { searchPlaces, lookupRoute, geocodeAddress, routeModes, routeUsage } from '../lib/daylog-places.js';
import { validWebp } from '../lib/daylog-image.js';
import { limits, uuidPattern } from '../public/js/daylog/config.js';
import { seoulToday, toCatalogCourse, visibleCourses } from '../lib/curated-courses.js';

// 세일로 운영 코스(JSON)는 기존 코스 찾기 목록 앞에 붙는다. 종료된 기간 한정 코스는 빠진다.
const curatedCatalog = () => visibleCourses().map(toCatalogCourse);

export const daylogApi = Router();
const bucket = 'daylog-course-images';
const tileTemplate = () => {
  const value = process.env.DAYLOG_MAP_TILE_URL;
  if (!value || !['{z}','{x}','{y}'].every(key => value.includes(key))) return null;
  try {
    const sample = new URL(value.replaceAll('{z}', '1').replaceAll('{x}', '1').replaceAll('{y}', '1'));
    return sample.protocol === 'https:' && !sample.username && !sample.password ? value : null;
  } catch { return null; }
};
// Kakao JavaScript key is public by design; restrict it to the site domain in Kakao Developers.
export const kakaoMapKey = () => /^[0-9a-f]{32}$/i.test(process.env.DAYLOG_KAKAO_JS_KEY || '') ? process.env.DAYLOG_KAKAO_JS_KEY : null;
const mock = () => process.env.DAYLOG_DEMO === '1' && process.env.NODE_ENV !== 'production';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const messages = {
  400: '입력값을 확인해주세요.', 401: '로그인이 필요합니다.', 403: '이용이 제한된 계정입니다. 문의하기에서 확인해주세요.', 404: '코스 또는 사진을 찾을 수 없습니다.',
  409: '다른 곳에서 코스가 변경되었습니다. 서버 초안을 불러온 뒤 다시 저장해주세요.',
  413: '파일 또는 입력 데이터가 너무 큽니다.', 429: '요청이 많습니다. 잠시 뒤 다시 시도해주세요.', 503: '코스 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.',
};
function fail(res, status) { return res.status(status).json({ error: messages[status] }); }
const mapLimits = new Map();
const mapUsage = { places: 0, geocode: 0, route: 0, limited: 0 };
function mapBudget(kind, limit) {
  return (req, res, next) => {
    const minute = Math.floor(Date.now() / 60_000);
    const key = kind + ':' + req.user.id;
    for (const [entry, window] of mapLimits) {
      if (window.minute < minute) mapLimits.delete(entry);
    }
    const count = mapLimits.get(key)?.count || 0;
    if (count >= limit || (!count && mapLimits.size >= 2048)) {
      mapUsage.limited++;
      res.set('Retry-After', String(60 - Math.floor(Date.now() % 60_000 / 1000)));
      return fail(res, 429);
    }
    mapLimits.set(key, { minute, count: count + 1 });
    mapUsage[kind]++;
    next();
  };
}
const requestClient = req => supabaseFor(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]);
function client() {
  const value = supabaseFor();
  if (!value) throw Object.assign(new Error('Course database unavailable'), { status: 503 });
  return value;
}
const api = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { fail(res, messages[error.status] ? error.status : 503); }
};
const validSlug = slug => slug.length <= 96 && slugPattern.test(slug);
const storagePath = (owner, course, file) => [owner, course, file].every(value => uuidPattern.test(value)) ? `${owner}/${course}/${file}.webp` : null;

function present(item, route = null) {
  const { cover, legacyImage, ...course } = item;
  const photoUrl = file => '/api/daylog/photos/' + course.id + '/' + file;
  const recommended = course.official ? recommendation(course.slug) : null;
  return { ...course, ...(recommended ? { event: recommended.event || null, visitDates: recommendationDates(recommended), estimatedCost: true } : {}),
    image: cover ? photoUrl(cover) : legacyImage, source: 'database',
    images: course.images.map(photoUrl), route,
    duration: route ? (course.duration || 0) + route.travelMinutes : course.duration,
    distanceMeters: route?.distanceMeters ?? course.distanceMeters,
    stops: course.stops.map(({ images, legacyImage: previous, ...stop }) => ({
      ...stop, image: images.length ? photoUrl(images[0]) : previous, images: images.map(photoUrl),
    })),
  };
}

export async function publicCourse(slug, withRoute = false, reader) {
  if (!validSlug(slug)) return null;
  if (mock()) return demoCourses.find(course => course.slug === slug) || null;
  const [item] = await db((reader || client()).rpc('daylog_public_courses', { p_slug: slug }));
  if (!item) return null;
  const walk = item.stops.slice(0,-1).every(stop => !stop.travelMode || stop.travelMode === 'walk');
  return present(item, withRoute && walk ? await lookupRoute(item.stops) : null);
}

daylogApi.use((_req, res, next) => { res.set('Cache-Control', 'no-store').vary('Authorization'); next(); });
daylogApi.get('/courses', api(async (req, res) => {
  if (mock()) return res.json({ source: 'mock', regions, categories, featuredSlug: 'seongsu-slow-day', courses: [...curatedCatalog(), ...demoCourses] });
  const courses = curatedCatalog();
  try {
    const connection = requestClient(req) || client();
    for (let offset = 0; ; offset += 100) {
      const batch = await db(connection.rpc('daylog_public_courses').range(offset, offset + 99));
      courses.push(...batch.map(item => present(item)));
      if (batch.length < 100) break;
    }
  } catch (error) {
    // DB 코스를 못 불러와도 운영 코스는 보여준다.
    if (!courses.length) throw error;
  }
  const databaseSlugs = new Set(courses.filter(item => item.source === 'database').map(item => item.slug));
  const visible = courses.filter(item => (item.source !== 'curated' || !databaseSlugs.has(item.slug))
    && (!item.visitDates || seoulToday() <= item.visitDates.to));
  res.json({ source: 'database', regions, categories, courses:visible, kakaoMapKey: kakaoMapKey() });
}));
daylogApi.get('/courses/:slug', api(async (req, res) => {
  const course = await publicCourse(req.params.slug, true, requestClient(req));
  if (!course) return fail(res, 404);
  res.json(course);
}));
daylogApi.get('/options', (_req, res) => res.json({ regions, categories, tiles: tileTemplate(), kakaoMapKey: kakaoMapKey(),
  routingModes: process.env.DAYLOG_OSRM_URL ? ['walk'] : [] }));
daylogApi.get('/map/usage', requireUser, api(async (req, res) => {
  if (await db(req.supabase.rpc('is_seoul_event_admin')) !== true) return fail(res, 403);
  res.json({ scope: 'instance', endpoints: mapUsage, osrm: routeUsage() });
}));
daylogApi.get('/mine', requireUser, api(async (req, res) => res.json(await db(req.supabase.rpc('daylog_owner_courses')))));
daylogApi.get('/mine/:id', requireUser, api(async (req, res) => {
  if (!uuidPattern.test(req.params.id)) return fail(res, 404);
  const [course] = await db(req.supabase.rpc('daylog_owner_courses', { p_id: req.params.id }));
  if (!course) return fail(res, 404);
  res.json(course);
}));
const json = express.json({ limit: '96kb' });
daylogApi.put('/mine/:id', requireUser, json, api(async (req, res) => {
  const { revision, data, publish = false } = req.body || {};
  if (!uuidPattern.test(req.params.id) || !Number.isInteger(revision) || typeof publish !== 'boolean' || !data) return fail(res, 400);
  if (publish && !process.env.SUPABASE_SERVICE_ROLE_KEY) return fail(res, 503);
  if (publish && Array.isArray(data.stops) && data.stops.some(stop => stop?.sourceRef === 'mock')) return fail(res, 400);
  res.json(await db(req.supabase.rpc('daylog_save_course', { p_id: req.params.id, p_revision: revision, p_data: data, p_publish: publish })));
}));
daylogApi.put('/mine/:id/status', requireUser, json, api(async (req, res) => {
  const { revision, status } = req.body || {};
  if (!uuidPattern.test(req.params.id) || !Number.isInteger(revision) || !['private', 'published', 'archived'].includes(status)) return fail(res, 400);
  res.json(await db(req.supabase.rpc('daylog_course_status', { p_id: req.params.id, p_revision: revision, p_status: status })));
}));
daylogApi.get('/reactions', requireUser, api(async (req, res) => res.json(await db(req.supabase.rpc('daylog_reactions')))));
daylogApi.put('/courses/:slug/reaction', requireUser, json, api(async (req, res) => {
  const { type, active } = req.body || {};
  if (!validSlug(req.params.slug) || !['like','bookmark'].includes(type) || typeof active !== 'boolean') return fail(res, 400);
  res.json(await db(req.supabase.rpc('daylog_react', { p_slug: req.params.slug, p_type: type, p_active: active })));
}));
daylogApi.get('/schedule', requireUser, api(async (req, res) => {
  const rows = await db(req.supabase.from('scheduled_courses').select('course_id,schedule_date,snapshot').order('schedule_date').order('course_id'));
  res.json(rows.map(({ course_id, schedule_date, snapshot }) => ({ ...snapshot, courseId: course_id, date: schedule_date })));
}));
daylogApi.put('/courses/:slug/schedule', requireUser, json, api(async (req, res) => {
  const { date } = req.body || {};
  if (!validSlug(req.params.slug) || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, 400);
  if (!permitsRecommendationDate(recommendation(req.params.slug), date)) {
    return res.status(400).json({ error:'행사 운영 기간의 날짜를 선택해주세요.' });
  }
  const args = { p_slug: req.params.slug, p_date: date };
  const service = process.env.DAYLOG_OSRM_URL && serviceClient();
  if (service) {
    const course = await publicCourse(req.params.slug, true, requestClient(req));
    if (!course || course.source !== 'database') return fail(res, 404);
    if (course.route) {
      const added = await db(service.rpc('daylog_record_schedule', {
        ...args, p_user: req.user.id, p_revision: course.liveRevision, p_travel: course.route.travelMinutes,
      }));
      return res.json({ added });
    }
  }
  res.json({ added: await db(req.supabase.rpc('daylog_schedule', args)) });
}));
daylogApi.delete('/schedule/:id/:date', requireUser, api(async (req, res) => {
  const { id, date } = req.params;
  if (!uuidPattern.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, 400);
  await db(req.supabase.from('scheduled_courses').delete().eq('course_id', id).eq('schedule_date', date));
  res.status(204).end();
}));
daylogApi.get('/places', requireUser, mapBudget('places', 30), api(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q || q.length > 80) return fail(res, 400);
  const catalog = async query => {
    try { return await db(req.supabase.rpc('daylog_place_search', { p_query: query })); }
    catch { return []; }
  };
  res.json(await searchPlaces(q, { catalog: mock() ? undefined : catalog }));
}));
daylogApi.get('/places/geocode', requireUser, mapBudget('geocode', 15), api(async (req, res) => {
  const address = String(req.query.address || '').trim();
  if (!address || address.length > 200) return fail(res, 400);
  try { res.json(await geocodeAddress(address)); }
  catch { fail(res, 503); }
}));
daylogApi.post('/route', requireUser, mapBudget('route', 40), json, api(async (req, res) => {
  const { stops, mode = 'walk' } = req.body || {};
  if (!Array.isArray(stops) || stops.length > 12 || !routeModes.includes(mode)) return fail(res, 400);
  const route = await lookupRoute(stops, { mode });
  res.json({ route, ...(route ? {} : { reason: mode === 'walk' ? 'unavailable' : 'unsupported-mode' }) });
}));

daylogApi.put('/images/:course/:file', requireUser, express.raw({ type: 'image/webp', limit: limits.imageBytes }), api(async (req, res) => {
  const path = storagePath(req.user.id, req.params.course, req.params.file);
  const body = req.body;
  if (!path || !validWebp(body)) return fail(res, 400);
  const storage = req.supabase.storage.from(bucket);
  const { error } = await storage.upload(path, body, { contentType: 'image/webp', cacheControl: '0', upsert: false });
  if (error) {
    // Retrying after a lost response uses the same ID. Confirm that the bytes match.
    const existing = await storage.download(path, {}, { cache: 'no-store' });
    if (existing.error || !Buffer.from(await existing.data.arrayBuffer()).equals(body)) return fail(res, 503);
  }
  res.json({ path });
}));
async function sendPhoto(res, source, path) {
  const { data, error } = await source.storage.from(bucket).download(path, {}, { cache: 'no-store' });
  if (error) return fail(res, 404);
  res.type('webp').send(Buffer.from(await data.arrayBuffer()));
}
daylogApi.get('/photos/:course/:file.webp', api(async (req, res) => {
  const { course, file } = req.params;
  if (!uuidPattern.test(course) || !uuidPattern.test(file)) return fail(res, 404);
  const service = serviceClient();
  if (!service) return fail(res, 503);
  if (req.get('authorization')) {
    const visible = await db(requestClient(req).from('courses').select('id').eq('id',course).maybeSingle());
    if (!visible) return fail(res,404);
  }
  const path = await db(service.rpc('daylog_public_image_path', { p_course: course, p_file: file + '.webp' }));
  if (!path) return fail(res, 404);
  await sendPhoto(res, service, path);
}));
daylogApi.get('/images/:owner/:course/:file.webp', requireUser, api(async (req, res) => {
  const { owner, course, file } = req.params;
  const path = storagePath(owner, course, file);
  if (!path || owner !== req.user.id) return fail(res, 404);
  await sendPhoto(res, req.supabase, path);
}));
daylogApi.delete('/images/:course/:file', requireUser, api(async (req, res) => {
  const path = storagePath(req.user.id, req.params.course, req.params.file);
  if (!path) return fail(res, 404);
  if (!await db(req.supabase.rpc('daylog_image_deletable', { p_path: path }))) return fail(res, 409);
  await db(req.supabase.storage.from(bucket).remove([path]));
  res.status(204).end();
}));
daylogApi.use((error, _req, res, _next) => fail(res, error.status === 413 ? 413 : 400));
