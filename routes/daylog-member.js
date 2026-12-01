import express, { Router } from 'express';
import { requireUser, serviceClient, supabaseFor, daylogResult } from '../lib/supabase.js';

// Phase 6 member endpoints: onboarding, preferences, profile options.
export const memberApi = Router();
const json = express.json({ limit: '8kb' });
const messages = {
  400: '입력값을 확인해주세요.', 401: '로그인이 필요합니다.', 403: '이용이 제한된 계정입니다.',
  404: '회원 정보를 찾을 수 없습니다.', 409: '이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해주세요.',
  429: '요청이 많습니다. 잠시 뒤 다시 시도해주세요.', 503: '회원 서비스에 연결하지 못했습니다. 잠시 뒤 다시 시도해주세요.',
};
const fail = (res, status) => res.status(status).json({ error: messages[status] });
const route = operation => async (req, res) => {
  res.set('Cache-Control', 'no-store').vary('Authorization');
  try { await operation(req, res); }
  catch (error) { fail(res, messages[error.status] ? error.status : 503); }
};
const own = (req, name, args) => daylogResult(req.supabase.rpc(name, args));
const list = value => Array.isArray(value) && value.length <= 6 && value.every(item => typeof item === 'string' && /^[a-z0-9-]{1,32}$/.test(item));

memberApi.get('/member', requireUser, route(async (req, res) => res.json(await own(req, 'daylog_member_state'))));
memberApi.get('/member/nickname', route(async (req, res) => {
  const name = String(req.query.name || '');
  if (name.trim().length < 2 || name.trim().length > 20) return fail(res, 400);
  const client = supabaseFor(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]);
  if (!client) return fail(res, 503);
  res.json({ available: await daylogResult(client.rpc('daylog_nickname_available', { p_name: name })) });
}));
memberApi.put('/member/onboarding', requireUser, json, route(async (req, res) => {
  const body = req.body || {};
  if (body.terms !== true || body.privacy !== true || typeof body.nickname !== 'string' || typeof body.boatName !== 'string'
    || !['ocean', 'white'].includes(body.design) || !list(body.interests) || !list(body.regions) || typeof body.marketing !== 'boolean') return fail(res, 400);
  const data = { terms: true, privacy: true, marketing: body.marketing, nickname: body.nickname, boatName: body.boatName,
    design: body.design, interests: body.interests, regions: body.regions };
  res.json(await own(req, 'daylog_member_onboard', { p_data: data }));
}));
memberApi.put('/member/preferences', requireUser, json, route(async (req, res) => {
  const { interests, regions, marketing } = req.body || {};
  if (!list(interests) || !list(regions) || typeof marketing !== 'boolean') return fail(res, 400);
  res.json(await own(req, 'daylog_member_preferences', { p_interests: interests, p_regions: regions, p_marketing: marketing }));
}));
memberApi.put('/member/boat-visibility', requireUser, json, route(async (req, res) => {
  if (typeof req.body?.show !== 'boolean') return fail(res, 400);
  res.json(await own(req, 'daylog_profile_boat', { p_show: req.body.show }));
}));
memberApi.delete('/member/avatar', requireUser, route(async (req, res) => {
  const old = await own(req, 'daylog_avatar_clear');
  const service = serviceClient();
  // The reference is cleared first, so a failed cleanup never leaves a visible photo.
  if (old && service) await service.storage.from('daylog-explorer-avatars').remove([req.user.id + '/' + old + '.webp']);
  res.json(await own(req, 'daylog_member_state'));
}));
memberApi.use((_error, _req, res, _next) => fail(res, 400));
