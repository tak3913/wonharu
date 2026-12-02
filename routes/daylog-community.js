import express, { Router } from 'express';
import { requireUser, serviceClient, supabaseFor, daylogResult } from '../lib/supabase.js';
import { validWebp } from '../lib/daylog-image.js';
import { limits, uuidPattern } from '../public/js/daylog/config.js';

export const communityApi = Router();
const json = express.json({ limit:'12kb' });
const avatarBucket = 'daylog-explorer-avatars';
const id = value => typeof value === 'string' && uuidPattern.test(value);
const offset = value => /^\d{1,5}$/.test(value ?? '') ? Math.min(Number(value),10000) : 0;
const present = (values, start, pageSize) => ({ items:values.slice(0,pageSize), next:values.length>pageSize ? start + pageSize : null });
const messages = {
  400:'입력값 또는 장착 가능한 아이템을 확인해주세요.', 401:'로그인이 필요합니다.',
  403:'이용이 제한된 계정입니다. 문의하기에서 확인해주세요.', 404:'이 콘텐츠를 찾을 수 없습니다.', 413:'요청이나 사진 크기가 제한을 초과했습니다.',
  429:'요청이 많습니다. 잠시 뒤 다시 시도해주세요.', 503:'커뮤니티에 연결하지 못했습니다. 잠시 뒤 다시 시도해주세요.',
};
const fail = (res,status) => res.status(status).json({error:messages[status]});
const route = operation => async (req,res) => {
  res.set('Cache-Control','no-store').vary('Authorization');
  try { await operation(req,res); }
  catch (error) { fail(res,messages[error.status] ? error.status : 503); }
};
export const viewerClient = req => supabaseFor(req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]);
const rpc = (client,name,args) => {
  if (!client) throw Object.assign(new Error('Missing connection'),{ status:503 });
  return daylogResult(client.rpc(name,args));
};
const get = (req,name,args) => rpc(viewerClient(req),name,args);
const own = (req,name,args) => rpc(req.supabase,name,args);
const booleans = (...values) => values.every(value => typeof value === 'boolean');
const validFilter = value => typeof value === 'string' && /^[a-z0-9-]{1,32}$/.test(value);
const storySlug = value => value.length <= 96 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const reply = (res,result) => result == null ? fail(res,404) : res.json(result);
export const avatarUrl = (profile,file) => '/api/daylog/community/avatars/' + profile + '/' + file + '.webp';
export const publicExplorer = (profile,client = supabaseFor()) => id(profile) ? rpc(client,'daylog_profile',{ p_id:profile }) : null;

communityApi.get('/community/courses/:slug/story',route(async(req,res)=>{
  if (!storySlug(req.params.slug)) return fail(res,404);
  reply(res,await get(req,'daylog_course_story_journals',{p_slug:req.params.slug}));
}));
communityApi.put('/community/courses/:slug/story/rating',requireUser,json,route(async(req,res)=>{
  const { score } = req.body || {};
  if (!storySlug(req.params.slug) || (score !== null && (!Number.isInteger(score) || score < 1 || score > 5))) return fail(res,400);
  reply(res,await own(req,'daylog_course_story_rate',{p_slug:req.params.slug,p_score:score}));
}));

communityApi.get('/community/feed',route(async(req,res)=>{
  const { mode = 'recommended', region, theme } = req.query;
  if (!['recommended','following','latest','saved'].includes(mode) || (region && !validFilter(region)) || (theme && !validFilter(theme))) return fail(res,400);
  const start=offset(req.query.offset);
  res.json(present(await get(req,'daylog_community_feed',{p_mode:mode,p_region:region || null,p_theme:theme || null,p_offset:start}),start,12));
}));
communityApi.get('/community/account',requireUser,route(async(req,res)=>res.json(await own(req,'daylog_community_account'))));
communityApi.put('/community/equipment',requireUser,json,route(async(req,res)=>{
  const { name,equipment } = req.body || {};
  if (typeof name !== 'string' || !equipment || typeof equipment !== 'object' || Array.isArray(equipment)) return fail(res,400);
  res.json(await own(req,'daylog_equipment_save',{p_name:name,p_equipment:equipment}));
}));
communityApi.put('/community/profile',requireUser,json,route(async(req,res)=>{
  const { nickname,introduction,visible,showCollection }=req.body || {};
  if (typeof nickname !== 'string' || typeof introduction !== 'string' || !booleans(visible,showCollection)) return fail(res,400);
  try { res.json(await own(req,'daylog_profile_save',{p_name:nickname,p_intro:introduction,p_visible:visible,p_stamps:showCollection})); }
  catch (error) {
    if (error.status === 409) return res.status(409).json({error:'이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해주세요.'});
    throw error;
  }
}));
communityApi.get('/community/explorers/:id',route(async(req,res)=>reply(res,await publicExplorer(req.params.id,viewerClient(req)))));
communityApi.get('/community/explorers/:id/relations',route(async(req,res)=>{
  if (!id(req.params.id) || !['followers','following'].includes(req.query.type)) return fail(res,400);
  const start=offset(req.query.offset);
  res.json(present(await get(req,'daylog_profile_relations',{p_id:req.params.id,p_inbound:req.query.type==='followers',p_offset:start}),start,12));
}));
for (const action of ['follow','block']) {
  communityApi.put('/community/explorers/:id/'+action,requireUser,json,route(async(req,res)=>{
    if (!id(req.params.id) || !booleans(req.body?.active)) return fail(res,400);
    res.json({active:await own(req,'daylog_'+action,{p_id:req.params.id,p_active:req.body.active})});
  }));
}
communityApi.get('/community/blocks',requireUser,route(async(req,res)=>res.json(await own(req,'daylog_block_list'))));

communityApi.get('/community/journals/:id',route(async(req,res)=>{
  if (!id(req.params.id)) return fail(res,404);
  const start=offset(req.query.offset);
  const data=await get(req,'daylog_journal_social',{p_id:req.params.id,p_offset:start});
  if (!data) return fail(res,404);
  res.json({...data,commentsPage:present(data.commentsList,start,20),commentsList:undefined});
}));
communityApi.put('/community/journals/:id/reaction',requireUser,json,route(async(req,res)=>{
  const { kind,active }=req.body || {};
  if (!id(req.params.id) || !['like','bookmark'].includes(kind) || !booleans(active)) return fail(res,400);
  res.json(await own(req,'daylog_journal_react',{p_id:req.params.id,p_kind:kind,p_active:active}));
}));
communityApi.put('/community/journals/:id/comments/:comment',requireUser,json,route(async(req,res)=>{
  const { action,body = '' }=req.body || {};
  if (!id(req.params.id) || !id(req.params.comment) || !['create','edit','delete'].includes(action) || typeof body !== 'string') return fail(res,400);
  res.json({saved:await own(req,'daylog_journal_comment',{p_id:req.params.id,p_comment:req.params.comment,p_action:action,p_body:body})});
}));

communityApi.get('/community/notifications',requireUser,route(async(req,res)=>{
  const start=offset(req.query.offset);
  const data=await own(req,'daylog_inbox',{p_offset:start});
  res.json({unread:data.unread,preferences:data.preferences,...present(data.entries,start,20)});
}));
communityApi.put('/community/notifications/read',requireUser,json,route(async(req,res)=>{
  const notice=req.body?.id ?? null;
  if (notice!==null && !id(notice)) return fail(res,400);
  res.json({read:await own(req,'daylog_inbox_read',{p_id:notice})});
}));
communityApi.put('/community/notifications/preference',requireUser,json,route(async(req,res)=>{
  const { kind,enabled }=req.body || {};
  if (typeof kind !== 'string' || !booleans(enabled)) return fail(res,400);
  res.json({enabled:await own(req,'daylog_inbox_preference',{p_kind:kind,p_enabled:enabled})});
}));
communityApi.post('/community/reports',requireUser,json,route(async(req,res)=>{
  const { kind,target,reason,detail = '' }=req.body || {};
  if (!['course','journal','comment','profile'].includes(kind) || !id(target) || typeof reason !== 'string' || typeof detail !== 'string') return fail(res,400);
  res.json({saved:await own(req,'daylog_report',{p_kind:kind,p_target:target,p_reason:reason,p_detail:detail})});
}));
communityApi.get('/community/admin/reports',requireUser,route(async(req,res)=>{
  const start=offset(req.query.offset);
  res.json(present(await own(req,'daylog_admin_reports',{p_offset:start}),start,30));
}));
communityApi.put('/community/admin/reports/:id',requireUser,json,route(async(req,res)=>{
  if (!id(req.params.id) || !['open','reviewed','dismissed'].includes(req.body?.status)) return fail(res,400);
  const done=await own(req,'daylog_admin_report_status',{p_id:req.params.id,p_status:req.body.status});
  if (!done) return fail(res,404);
  res.status(204).end();
}));

communityApi.put('/community/avatar',requireUser,express.raw({type:'image/webp',limit:limits.imageBytes}),route(async(req,res)=>{
  if (!id(req.query.file) || !validWebp(req.body)) return fail(res,400);
  const service=serviceClient();
  if (!service) return fail(res,503);
  const storage=service.storage.from(avatarBucket);
  // The profile limit is checked before a new object reaches Storage.
  await own(req,'daylog_avatar_upload_allowed');
  const file=req.query.file;
  const path=req.user.id+'/'+file+'.webp';
  const upload=await storage.upload(path,req.body,{contentType:'image/webp',upsert:false,cacheControl:'0'});
  if (upload.error) {
    const previous=await storage.download(path,{}, {cache:'no-store'});
    if (previous.error || !Buffer.from(await previous.data.arrayBuffer()).equals(req.body)) return fail(res,503);
  }
  const old=await rpc(service,'daylog_avatar_swap',{p_user:req.user.id,p_file:file});
  if (old && old!==file) {
    // Swap succeeds before cleanup. A failed cleanup cannot make the previous file public.
    await storage.remove([req.user.id+'/'+old+'.webp']);
  }
  res.json(await own(req,'daylog_community_account'));
}));
communityApi.get('/community/avatars/:profile/:file.webp',route(async(req,res)=>{
  const { profile,file }=req.params;
  if (!id(profile) || !id(file)) return fail(res,404);
  const service=serviceClient(), token=req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!service) return fail(res,503);
  let user=null;
  if (token) {
    const { data }=await supabaseFor(token).auth.getUser(token);
    if (!data?.user) return fail(res,401);
    user=data.user;
  }
  const input={p_id:profile,p_file:file,p_viewer:user?.id ?? null};
  const path=await rpc(service,'daylog_avatar_path',input);
  if (!path) return fail(res,404);
  const result=await service.storage.from(avatarBucket).download(path,{}, {cache:'no-store'});
  if (result.error || !await rpc(service,'daylog_avatar_path',input)) return fail(res,404);
  res.type('webp').send(Buffer.from(await result.data.arrayBuffer()));
}));
communityApi.use((error,_req,res,_next)=>fail(res,error.status===413 ? 413 : 400));
