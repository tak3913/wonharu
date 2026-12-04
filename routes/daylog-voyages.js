import { permitsRecommendationDate, recommendation } from '../lib/sailro-recommendations.js';
import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { requireUser, serviceClient, supabaseFor, daylogResult as db } from '../lib/supabase.js';
import { validWebp } from '../lib/daylog-image.js';
import { lookupRoute } from '../lib/daylog-places.js';
import { limits, uuidPattern } from '../public/js/daylog/config.js';

export const voyageApi = Router();
const bucket = 'daylog-voyage-photos';
const json = express.json({ limit: '10kb' });
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const validId = value => typeof value === 'string' && uuidPattern.test(value);
const validPosition = value => Number.isInteger(value) && value >= 1 && value <= limits.stops;
const messages = {
  400: '입력값, 목적지 상태 또는 사진 한도를 확인해주세요.',
  403: '이용이 제한된 계정입니다. 문의하기에서 확인해주세요.',
  404: '항해 기록을 찾을 수 없습니다.',
  409: '항해 기록이 이미 변경되었습니다. 최신 기록을 확인하고 다시 시도해주세요.',
  413: '파일 또는 입력 데이터가 너무 큽니다.',
  503: '항해 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.',
};
const fail = (res, status) => res.status(status).json({ error: messages[status] });
const handle = handler => async (req, res) => {
  res.set('Cache-Control', 'no-store').vary('Authorization');
  try { await handler(req, res); }
  catch (error) { fail(res, messages[error.status] ? error.status : 503); }
};
const rpc = (req, name, args) => db(req.supabase.rpc(name, args));
const ownerDetail = async (req, id) => {
  const voyage = await rpc(req, 'daylog_voyage_detail', { p_id: id });
  if (voyage) voyage.gpsEnabled = process.env.DAYLOG_VOYAGE_GPS === '1' && (voyage.gpsEnabled ?? true);
  return voyage;
};
const validWrite = ({ revision, write }) => Number.isInteger(revision) && revision >= 0 && validId(write);

export async function publicJournal(id, reader = supabaseFor()) {
  if (!validId(id)) return null;
  if (!reader) throw new Error('Journal database unavailable');
  return db(reader.rpc('daylog_public_journal', { p_id: id }));
}

voyageApi.get('/voyages/account', requireUser, handle(async (req, res) => {
  res.json(await rpc(req, 'daylog_voyage_account'));
}));
voyageApi.put('/voyages/boat', requireUser, json, handle(async (req, res) => {
  const { name, design } = req.body || {};
  if (typeof name !== 'string' || !['ocean','white'].includes(design)) return fail(res, 400);
  res.json(await rpc(req, 'daylog_boat_update', { p_name: name, p_design: design }));
}));
voyageApi.post('/voyages', requireUser, json, handle(async (req, res) => {
  const { id, courseId, date = null } = req.body || {};
  if (!validId(id) || !validId(courseId) || (date !== null && !validDate(date))) return fail(res, 400);
  const rows = await db(req.supabase.from('courses').select('slug').eq('id',courseId));
  if (!permitsRecommendationDate(recommendation(rows[0]?.slug))) {
    return res.status(400).json({ error:'이 항로는 행사 운영 기간에 출항할 수 있어요.' });
  }
  res.json(await rpc(req, 'daylog_voyage_start', { p_id: id, p_course: courseId, p_date: date }));
}));
voyageApi.get('/voyages/:id', requireUser, handle(async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 404);
  const value = await ownerDetail(req, req.params.id);
  if (!value) return fail(res, 404);
  res.json(value);
}));
voyageApi.put('/voyages/:id/status', requireUser, json, handle(async (req, res) => {
  const body = req.body || {};
  if (!validId(req.params.id) || !validWrite(body) || !['in_progress','paused','completed','abandoned'].includes(body.status)) return fail(res, 400);
  res.json(await rpc(req, 'daylog_voyage_status', { p_id: req.params.id, p_revision: body.revision, p_write: body.write, p_status: body.status }));
}));
voyageApi.put('/voyages/:id/stops/:position', requireUser, json, handle(async (req, res) => {
  const body = req.body || {};
  const position = Number(req.params.position);
  if (!validId(req.params.id) || !validPosition(position) || !validWrite(body)
    || !['pending','visited','skipped'].includes(body.status) || typeof body.note !== 'string' || typeof body.locate !== 'boolean') return fail(res, 400);
  // Location travels once with a visit. The database computes the result and discards the input.
  const locate = body.locate && body.status === 'visited' && (await ownerDetail(req, req.params.id))?.gpsEnabled === true;
  const measured = key => locate && Number.isFinite(body.location?.[key]) ? body.location[key] : null;
  res.json(await rpc(req, 'daylog_visit_save', {
    p_id: req.params.id, p_position: position, p_revision: body.revision, p_write: body.write,
    p_status: body.status, p_note: body.note, p_locate: locate, p_lat: measured('latitude'),
    p_lon: measured('longitude'), p_accuracy: measured('accuracy'),
  }));
}));
voyageApi.put('/voyages/:id/stops/:position/order', requireUser, json, handle(async (req, res) => {
  const { photos } = req.body || {};
  const position = Number(req.params.position);
  if (!validId(req.params.id) || !validPosition(position) || !Array.isArray(photos)
    || photos.length > limits.voyageStopImages || !photos.every(validId)) return fail(res, 400);
  res.json(await rpc(req, 'daylog_voyage_photo_order', { p_id: req.params.id, p_position: position, p_ids: photos }));
}));
voyageApi.put('/voyages/:id/journal', requireUser, json, handle(async (req, res) => {
  const body = req.body || {};
  if (!validId(req.params.id) || !validWrite(body) || typeof body.title !== 'string' || typeof body.introduction !== 'string'
    || typeof body.published !== 'boolean' || (body.cover !== null && !validId(body.cover))) return fail(res, 400);
  res.json(await rpc(req, 'daylog_journal_save', {
    p_id: req.params.id, p_revision: body.revision, p_write: body.write, p_title: body.title,
    p_intro: body.introduction, p_cover: body.cover, p_public: body.published,
  }));
}));
voyageApi.get('/journals/:id', handle(async (req, res) => {
  const journal = await publicJournal(req.params.id,viewer(req));
  if (!journal) return fail(res, 404);
  res.json(journal);
}));
voyageApi.get('/journals/:id/route', handle(async (req, res) => {
  const journal = await publicJournal(req.params.id,viewer(req));
  if (!journal) return fail(res,404);
  const stops = journal.plan?.map(({ coords }) => ({ longitude:coords[0], latitude:coords[1] }));
  res.json({ route:stops?.length === journal.stops.length ? await lookupRoute(stops) : null });
}));
voyageApi.put('/voyages/:id/stops/:position/photos/:file', requireUser,
  express.raw({ type: 'image/webp', limit: limits.imageBytes }), handle(async (req, res) => {
    const { id, file } = req.params;
    const position = Number(req.params.position);
    const body = req.body;
    if (!validId(id) || !validId(file) || !validPosition(position) || !validWebp(body)) return fail(res, 400);
    const service = serviceClient();
    if (!service) return fail(res, 503);
    const input = { p_user: req.user.id, p_id: id, p_photo: file };
    const metadata = { ...input, p_position: position, p_size: body.length, p_digest: createHash('sha256').update(body).digest('hex') };
    const reservation = await service.rpc('daylog_voyage_photo_reserve_deduplicated', metadata);
    const path = await db(reservation.error?.code === 'PGRST202'
      ? service.rpc('daylog_voyage_photo_reserve', metadata) : reservation);
    const reserved = { ...input, p_photo: path.split('/').at(-1).slice(0, -'.webp'.length) };
    const storage = service.storage.from(bucket);
    const uploaded = await storage.upload(path, body, { upsert: false, contentType: 'image/webp', cacheControl: '0' });
    if (uploaded.error) {
      const previous = await storage.download(path, {}, { cache: 'no-store' });
      if (previous.error || !Buffer.from(await previous.data.arrayBuffer()).equals(body)) return fail(res, 503);
    }
    try {
      if (!await db(service.rpc('daylog_voyage_photo_ready', reserved))) {
        await storage.remove([path]);
        return fail(res, 409);
      }
    } catch (error) {
      if (error.status === 404) await storage.remove([path]);
      throw error;
    }
    res.json(await ownerDetail(req, id));
  }));
voyageApi.delete('/voyages/:id/photos/:file', requireUser, handle(async (req, res) => {
  const { id, file } = req.params;
  if (!validId(id) || !validId(file)) return fail(res, 404);
  const service = serviceClient();
  if (!service) return fail(res, 503);
  const input = { p_user: req.user.id, p_id: id, p_photo: file };
  const path = await db(service.rpc('daylog_voyage_photo_delete', { ...input, p_finish: false }));
  if (path) {
    await db(service.storage.from(bucket).remove([path]));
    await db(service.rpc('daylog_voyage_photo_delete', { ...input, p_finish: true }));
  }
  res.json(await ownerDetail(req, id));
}));
const viewer = req => supabaseFor(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]);
async function sendPhoto(req, res, userId) {
  const { id, file } = req.params;
  if (!validId(id) || !validId(file)) return fail(res, 404);
  const service = serviceClient();
  if (!service) return fail(res, 503);
  const signedPublic = !userId && req.get('authorization');
  if (signedPublic && !await publicJournal(id,viewer(req))) return fail(res,404);
  const input = { p_user: userId, p_id: id, p_photo: file };
  const path = await db(service.rpc('daylog_voyage_photo_access', input));
  if (!path) return fail(res, 404);
  const { data, error } = await service.storage.from(bucket).download(path, {}, { cache: 'no-store' });
  if (error || (!userId && !await db(service.rpc('daylog_voyage_photo_access', input)))
    || (signedPublic && !await publicJournal(id,viewer(req)))) return fail(res, 404);
  res.type('webp').send(Buffer.from(await data.arrayBuffer()));
}
voyageApi.get('/voyages/:id/photos/:file.webp', requireUser, handle((req, res) => sendPhoto(req, res, req.user.id)));
voyageApi.get('/journals/:id/photos/:file.webp', handle((req, res) => sendPhoto(req, res, null)));
voyageApi.use((error, _req, res, _next) => fail(res, error.status === 413 ? 413 : 400));
