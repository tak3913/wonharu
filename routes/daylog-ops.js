import express, { Router } from 'express';
import { requireUser, serviceClient, supabaseFor, daylogResult } from '../lib/supabase.js';
import { uuidPattern } from '../public/js/daylog/config.js';

// Phase 5 operations: public spots and notices, account deletion, and the admin API.
// Every admin RPC checks public.is_seoul_event_admin() in the database; the server adds no trust of its own.
export const opsApi = Router();
const json = express.json({ limit: '16kb' });
const id = value => typeof value === 'string' && uuidPattern.test(value);
const offset = value => /^\d{1,5}$/.test(value ?? '') ? Math.min(Number(value), 10000) : 0;
const page = (rows, start, size) => ({ items: rows.slice(0, size), next: rows.length > size ? start + size : null });
const regionPattern = /^[a-z0-9-]{1,32}$/;
const categories = ['exhibition', 'food', 'cafe', 'unique', 'shop', 'walk'];
const messages = {
  400: '입력값을 확인해주세요.', 401: '로그인이 필요합니다.', 403: '이용이 제한된 계정입니다. 문의하기에서 확인해주세요.',
  404: '요청한 내용을 찾을 수 없거나 권한이 없습니다.', 409: '다른 곳에서 변경되었습니다. 새로고침 후 다시 시도해주세요.',
  429: '요청이 많습니다. 잠시 뒤 다시 시도해주세요.', 503: '운영 서비스에 연결하지 못했습니다. 잠시 뒤 다시 시도해주세요.',
};
const fail = (res, status) => res.status(status).json({ error: messages[status] });
const route = operation => async (req, res) => {
  res.set('Cache-Control', 'no-store').vary('Authorization');
  try { await operation(req, res); }
  catch (error) {
    if (!messages[error.status]) console.error('[daylog/ops]', req.method, req.route?.path, error?.message || error);
    fail(res, messages[error.status] ? error.status : 503);
  }
};
const viewer = req => supabaseFor(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]);
const rpc = (client, name, args) => {
  if (!client) throw Object.assign(new Error('Missing connection'), { status: 503 });
  return daylogResult(client.rpc(name, args));
};
const own = (req, name, args) => rpc(req.supabase, name, args);

// Public ----------------------------------------------------------------------------------------------
opsApi.get('/spots', route(async (req, res) => {
  const { region, category } = req.query;
  if (!regionPattern.test(region || '') || (category && !categories.includes(category))) return fail(res, 400);
  res.json({ items: await rpc(viewer(req), 'daylog_spots_public', { p_region: region, p_category: category || null, p_limit: 8 }) });
}));
opsApi.put('/spots/:id/save', requireUser, json, route(async (req, res) => {
  if (!id(req.params.id) || typeof req.body?.active !== 'boolean') return fail(res, 400);
  res.json({ active: await own(req, 'daylog_spot_save', { p_id: req.params.id, p_active: req.body.active }) });
}));
opsApi.get('/spots/saved', requireUser, route(async (req, res) => res.json({ items: await own(req, 'daylog_spot_saved') })));
opsApi.get('/notices', route(async (req, res) => res.json({ items: await rpc(viewer(req), 'daylog_notices_public') })));

// Account deletion ------------------------------------------------------------------------------------
const buckets = ['daylog-course-images', 'daylog-voyage-photos', 'daylog-explorer-avatars'];
async function removeFiles(service, files) {
  let failed = 0;
  for (const bucket of buckets) {
    const paths = files.filter(file => file.bucket === bucket).map(file => file.path);
    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await service.storage.from(bucket).remove(paths.slice(index, index + 100));
      if (error) failed += Math.min(100, paths.length - index);
    }
  }
  return failed;
}
// 원하루 사진·영상은 <사용자>/<하루>/<칸>/<파일> 폴더에 있다. 하루 행은 계정 삭제 때 함께 지워지므로(외래 키),
// 파일은 사용자 폴더를 끝까지 훑어서 지운다. 실패한 개수만 돌려준다.
async function removeWonharuMedia(service, owner) {
  const storage = service.storage.from('wonharu-media');
  const files = [];
  async function walk(prefix, depth) {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const item of data || []) {
        const path = prefix + '/' + item.name;
        if (item.id) files.push(path);
        else if (depth < 3) await walk(path, depth + 1);
      }
      if (!data || data.length < 1000) break;
    }
  }
  try { await walk(owner, 0); } catch (error) { console.error('[daylog/account] wonharu media listing failed:', error?.message || error); return 1; }
  let failed = 0;
  for (let index = 0; index < files.length; index += 100) {
    const { error } = await storage.remove(files.slice(index, index + 100));
    if (error) failed += Math.min(100, files.length - index);
  }
  return failed;
}
opsApi.delete('/account', requireUser, json, route(async (req, res) => {
  if (req.body?.confirm !== '계정 삭제') return fail(res, 400);
  // Deletion needs a fresh sign-in (password or social) so a stolen long-lived session cannot erase the account.
  const signedIn = Date.parse(req.user.last_sign_in_at || '');
  if (!Number.isFinite(signedIn) || Date.now() - signedIn > 15 * 60 * 1000) {
    return res.status(403).json({ error: '보안을 위해 다시 로그인한 뒤 계정을 삭제할 수 있어요.', reauth: true });
  }
  const service = serviceClient();
  if (!service) return fail(res, 503);
  // Database rows first (one transaction), then files, then the Auth user. Each step is safe to retry.
  const prepared = await rpc(service, 'daylog_account_delete_prepare', { p_user: req.user.id });
  const failedFiles = await removeFiles(service, prepared.files || []) + await removeWonharuMedia(service, req.user.id);
  if (failedFiles) console.error('[daylog/account] storage cleanup left', failedFiles, 'files for the orphan report');
  const { error } = await service.auth.admin.deleteUser(req.user.id);
  if (error) {
    console.error('[daylog/account] auth deletion failed:', error.message);
    return fail(res, 503);
  }
  res.json({ deleted: true, coursesRemoved: prepared.coursesRemoved, coursesScrubbed: prepared.coursesScrubbed });
}));

// Admin -----------------------------------------------------------------------------------------------
const admin = Router();
opsApi.use('/admin', requireUser, admin);
const list = (name, size, args = () => ({})) => route(async (req, res) => {
  const start = offset(req.query.offset);
  res.json(page(await own(req, name, { p_offset: start, ...args(req) }), start, size));
});
const reason = value => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 300;

admin.get('/overview', route(async (req, res) => res.json(await own(req, 'daylog_admin_overview'))));
admin.get('/users', list('daylog_admin_users', 30, req => ({ p_query: typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : null })));
admin.put('/users/:id/flag', json, route(async (req, res) => {
  const { test, until = null, reason: why = '' } = req.body || {};
  const date = until === null ? null : new Date(until);
  if (!id(req.params.id) || typeof test !== 'boolean' || typeof why !== 'string' || why.length > 300 || (date && Number.isNaN(date.getTime()))) return fail(res, 400);
  res.json({ saved: await own(req, 'daylog_admin_user_flag', { p_user: req.params.id, p_test: test, p_until: date?.toISOString() ?? null, p_reason: why }) });
}));
admin.get('/courses', list('daylog_admin_courses', 30, req => ({ p_filter: ['public', 'official', 'all'].includes(req.query.filter) ? req.query.filter : 'public' })));
admin.put('/courses/:id', json, route(async (req, res) => {
  const body = req.body || {};
  if (!id(req.params.id) || typeof body.official !== 'boolean' || typeof body.featured !== 'boolean') return fail(res, 400);
  const data = { official: body.official, featured: body.featured, priority: Number(body.priority) || 0,
    startsOn: body.startsOn || '', endsOn: body.endsOn || '', checkedOn: body.checkedOn || '', sources: String(body.sources || '').slice(0, 2000) };
  res.json({ saved: await own(req, 'daylog_admin_course_update', { p_id: req.params.id, p_data: data }) });
}));
admin.put('/courses/:id/hide', json, route(async (req, res) => {
  if (!id(req.params.id) || !reason(req.body?.reason)) return fail(res, 400);
  res.json({ saved: await own(req, 'daylog_admin_course_hide', { p_id: req.params.id, p_reason: req.body.reason }) });
}));
admin.get('/journals', list('daylog_admin_journals', 30));
admin.put('/journals/:id/hide', json, route(async (req, res) => {
  if (!id(req.params.id) || !reason(req.body?.reason)) return fail(res, 400);
  res.json({ saved: await own(req, 'daylog_admin_journal_hide', { p_id: req.params.id, p_reason: req.body.reason }) });
}));
admin.get('/comments', list('daylog_admin_comments', 30));
admin.delete('/comments/:id', json, route(async (req, res) => {
  if (!id(req.params.id) || !reason(req.body?.reason)) return fail(res, 400);
  res.json({ saved: await own(req, 'daylog_admin_comment_delete', { p_id: req.params.id, p_reason: req.body.reason }) });
}));
admin.get('/spots', list('daylog_admin_spots', 50, req => ({ p_status: ['draft', 'published', 'closed', 'hidden'].includes(req.query.status) ? req.query.status : null })));
admin.put('/spots/:id', json, route(async (req, res) => {
  if (!id(req.params.id) || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return fail(res, 400);
  res.json({ id: await own(req, 'daylog_admin_spot_save', { p_id: req.params.id, p_data: req.body }) });
}));
admin.get('/notices', route(async (req, res) => res.json({ items: await own(req, 'daylog_admin_notices') })));
admin.put('/notices/:id', json, route(async (req, res) => {
  if (!id(req.params.id) || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return fail(res, 400);
  res.json({ id: await own(req, 'daylog_admin_notice_save', { p_id: req.params.id, p_data: req.body }) });
}));
admin.put('/settings/:key', json, route(async (req, res) => {
  if (!['voyage_photo_count', 'voyage_photo_bytes'].includes(req.params.key) || !Number.isSafeInteger(req.body?.value)) return fail(res, 400);
  res.json({ saved: await own(req, 'daylog_admin_setting_save', { p_key: req.params.key, p_value: req.body.value }) });
}));
admin.get('/actions', list('daylog_admin_actions_list', 50));
admin.get('/storage/orphans', route(async (req, res) => {
  res.json({ items: await own(req, 'daylog_storage_orphans', { p_grace_hours: 168 }) });
}));
// Deletes only files that are still unreferenced at the time of the request. Storage has no trash,
// so the admin must confirm the exact count shown in the preview.
admin.post('/storage/cleanup', json, route(async (req, res) => {
  const service = serviceClient();
  if (!service) return fail(res, 503);
  const files = await own(req, 'daylog_storage_orphans', { p_grace_hours: 168 });
  if (req.body?.confirmCount !== files.length) return fail(res, 409);
  const stale = await own(req, 'daylog_stale_photo_reservations');
  const failed = await removeFiles(service, [...files, ...stale]);
  await own(req, 'daylog_admin_storage_cleaned', { p_removed: files.length + stale.length - failed, p_failed: failed });
  res.json({ removed: files.length + stale.length - failed, failed });
}));
opsApi.use((_error, _req, res, _next) => fail(res, 400));
