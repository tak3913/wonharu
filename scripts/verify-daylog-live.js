#!/usr/bin/env node
// Live verification against the deployed site and the real Supabase project (Auth, PostgreSQL, Storage).
// Run only with approved test accounts that an admin has flagged as test accounts (/operations > 사용자).
//
//   DAYLOG_LIVE_ORIGIN=https://example.com
//   DAYLOG_LIVE_ACCOUNTS='[{"email":"a@...","password":"..."},{"email":"b@...","password":"..."},{"email":"c@...","password":"..."}]'
//   node scripts/verify-daylog-live.js            # leaves test content private at the end
//   node scripts/verify-daylog-live.js --delete-accounts   # also deletes the three test accounts
//
// SUPABASE_URL and SUPABASE_ANON_KEY come from .env (public values). The service role key is not used.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const origin = (process.env.DAYLOG_LIVE_ORIGIN || '').replace(/\/$/, '');
const accounts = JSON.parse(process.env.DAYLOG_LIVE_ACCOUNTS || '[]');
if (!/^(https:\/\/|http:\/\/127\.0\.0\.1:)/.test(origin) || accounts.length < 3 || !process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
  console.error('DAYLOG_LIVE_ORIGIN(https), DAYLOG_LIVE_ACCOUNTS(3개), SUPABASE_URL, SUPABASE_ANON_KEY가 필요합니다.');
  process.exit(2);
}
const results = [];
const step = async (name, run) => {
  try { await run(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (error) { results.push(['FAIL', name, error.message]); console.log('FAIL', name, '-', error.message); }
};
async function signIn({ email, password }) {
  const response = await fetch(process.env.SUPABASE_URL + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: process.env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const body = await response.json();
  if (!response.ok) throw new Error('로그인 실패: ' + (body.error_description || body.msg || response.status));
  return { token: body.access_token, id: body.user.id };
}
const call = (user, path, { method = 'GET', body, raw, type } = {}) => fetch(origin + '/api/daylog' + path, {
  method, headers: { ...(user ? { Authorization: 'Bearer ' + user.token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(raw ? { 'Content-Type': type } : {}) },
  body: raw || (body ? JSON.stringify(body) : undefined) });
const ok = async (response, label) => { if (!response.ok) throw new Error(`${label} HTTP ${response.status}`); return response.status === 204 ? null : response.json(); };

const users = [];
await step('실제 Supabase Auth 이메일 로그인 3계정', async () => { for (const account of accounts.slice(0, 3)) users.push(await signIn(account)); });
if (users.length < 3) process.exit(1);
const [a, b, c] = users;
const image = await readFile(new URL('../public/assets/daylog/forest.webp', import.meta.url));
const course = randomUUID(), cover = randomUUID(), voyage = randomUUID(), photo = randomUUID();
let slug;

await step('관리자 API는 일반 계정에 거부', async () => { assert.equal((await call(b, '/admin/overview')).status, 404); });
await step('계정 A 프로필 공개 저장', async () => {
  await ok(await call(a, '/community/profile', { method: 'PUT', body: { nickname: '라이브 검증 A', introduction: '운영 검증 계정', visible: true, showCollection: false } }), 'profile');
});
await step('실제 Storage 코스 사진 업로드', async () => {
  await ok(await call(a, `/images/${course}/${cover}`, { method: 'PUT', raw: image, type: 'image/webp' }), 'upload');
});
await step('코스 작성·공개', async () => {
  const data = { title: '라이브 검증 코스', description: '운영 검증용 코스입니다.', region: 'seongsu', themes: ['solo'], tags: [],
    cover: `${a.id}/${course}/${cover}.webp`, images: [],
    stops: [{ name: '서울숲', kind: '산책', address: '서울특별시 성동구 뚝섬로 273', stayMinutes: 30, images: [] },
      { name: '성수 산책길', kind: '산책', address: '서울 성동구 성수동', stayMinutes: 30, images: [] }] };
  const saved = await ok(await call(a, '/mine/' + course, { method: 'PUT', body: { revision: 0, data, publish: true } }), 'publish');
  slug = saved.slug;
  assert.ok(slug);
});
await step('익명 공개 코스 조회와 공개 사진', async () => {
  const detail = await ok(await call(null, '/courses/' + slug), 'detail');
  assert.equal(detail.title, '라이브 검증 코스');
  assert.equal((await fetch(origin + detail.image)).status, 200);
});
await step('B 좋아요·저장·일정 등록', async () => {
  await ok(await call(b, `/courses/${slug}/reaction`, { method: 'PUT', body: { type: 'like', active: true } }), 'like');
  await ok(await call(b, `/courses/${slug}/reaction`, { method: 'PUT', body: { type: 'bookmark', active: true } }), 'bookmark');
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  await ok(await call(b, `/courses/${slug}/schedule`, { method: 'PUT', body: { date } }), 'schedule');
});
await step('B 항해 시작·방문·사진·완료·일지 공개', async () => {
  await ok(await call(b, '/voyages', { method: 'POST', body: { id: voyage, courseId: course } }), 'start');
  const reserve = await call(b, `/voyages/${voyage}/stops/1/photos/${photo}`, { method: 'PUT', raw: image, type: 'image/webp' });
  if (!reserve.ok) throw new Error('voyage photo HTTP ' + reserve.status);
  let detail = await ok(await call(b, '/voyages/' + voyage), 'detail');
  for (const stop of detail.stops) {
    detail = await ok(await call(b, `/voyages/${voyage}/stops/${stop.position}`, { method: 'PUT',
      body: { revision: stop.revision, write: randomUUID(), status: 'visited', note: '', locate: false } }), 'visit');
  }
  detail = await ok(await call(b, `/voyages/${voyage}/status`, { method: 'PUT', body: { revision: detail.revision, write: randomUUID(), status: 'completed' } }), 'complete');
  await ok(await call(b, `/voyages/${voyage}/journal`, { method: 'PUT',
    body: { revision: detail.journal?.revision ?? 0, write: randomUUID(), title: '라이브 검증 일지', introduction: '', cover: photo, published: true } }), 'journal');
});
await step('C 공개 일지 조회·댓글·신고', async () => {
  await ok(await call(c, '/journals/' + voyage), 'journal');
  await ok(await call(c, `/community/journals/${voyage}/comments/${randomUUID()}`, { method: 'PUT', body: { action: 'create', body: '라이브 댓글 검증' } }), 'comment');
  await ok(await call(c, '/community/reports', { method: 'POST', body: { kind: 'journal', target: voyage, reason: 'other', detail: '라이브 검증 신고' } }), 'report');
});
await step('A 알림에 완주 알림 도착', async () => {
  const inbox = await ok(await call(a, '/community/notifications'), 'inbox');
  assert.ok(inbox.items.some(item => item.type === 'course_full'));
});
await step('B 업적·스탬프 지급 (실제 DB 함수)', async () => {
  const account = await ok(await call(b, '/community/account'), 'account');
  assert.ok(account.achievements.find(item => item.id === 'first').acquiredAt);
});
await step('B가 C 차단 시 C에게 일지 비노출', async () => {
  const profile = await ok(await call(c, '/community/account'), 'c account');
  await ok(await call(c, '/community/profile', { method: 'PUT', body: { nickname: '라이브 검증 C', introduction: '', visible: true, showCollection: false } }), 'c profile');
  await ok(await call(b, `/community/explorers/${profile.profile.id}/block`, { method: 'PUT', body: { active: true } }), 'block');
  assert.equal((await call(c, '/journals/' + voyage)).status, 404);
  await ok(await call(b, `/community/explorers/${profile.profile.id}/block`, { method: 'PUT', body: { active: false } }), 'unblock');
});
await step('일지 비공개 전환 후 익명 일지·사진 404 (CDN 캐시 포함)', async () => {
  const detail = await ok(await call(b, '/voyages/' + voyage), 'detail');
  await ok(await call(b, `/voyages/${voyage}/journal`, { method: 'PUT',
    body: { revision: detail.journal.revision, write: randomUUID(), title: '라이브 검증 일지', introduction: '', cover: photo, published: false } }), 'private');
  assert.equal((await call(null, '/journals/' + voyage)).status, 404);
  assert.equal((await fetch(`${origin}/api/daylog/journals/${voyage}/photos/${photo}.webp`)).status, 404);
});
await step('코스 비공개 전환 후 익명 404', async () => {
  const mine = await ok(await call(a, '/mine/' + course), 'mine');
  await ok(await call(a, `/mine/${course}/status`, { method: 'PUT', body: { revision: mine.revision, status: 'private' } }), 'private');
  assert.equal((await call(null, '/courses/' + slug)).status, 404);
});
if (process.argv.includes('--delete-accounts')) {
  await step('계정 삭제 (3계정)', async () => {
    for (const user of users) await ok(await call(user, '/account', { method: 'DELETE', body: { confirm: '계정 삭제' } }), 'delete');
  });
}
const failed = results.filter(([state]) => state === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} 통과`);
process.exitCode = failed.length ? 1 : 0;
