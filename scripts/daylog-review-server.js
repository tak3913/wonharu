#!/usr/bin/env node
// Local design-review server: the real DAYLOG app on an isolated in-memory database with a fake Supabase.
//
//   npm run review            → http://127.0.0.1:4100/design-review
//   REVIEW_PORT=4200 npm run review
//
// Nothing here talks to the real Supabase. Review accounts, courses, voyages and journals live in memory and
// disappear when the process stops. The review hub and its account switching exist only in this process.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

process.env.DAYLOG_DESIGN_REVIEW = '1';
delete process.env.VERCEL;
if (process.env.NODE_ENV === 'production') delete process.env.NODE_ENV;
for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'DAYLOG_KAKAO_JS_KEY', 'DAYLOG_VWORLD_KEY']) delete process.env[key];

const { startDaylogBackend } = await import('./daylog-browser-fixture.js');
const { setReview } = await import('../lib/daylog-review.js');

const port = Number(process.env.REVIEW_PORT || 4100);
const reviewMode = req => (req.headers.cookie?.match(/(?:^|; )daylog_review_mode=([^;]*)/) || [])[1] || '';
const backend = await startDaylogBackend(6, {
  port,
  extraUsers: [{ email: 'new-member@review.test', metadata: {} }],
  // Review-only API states, chosen on /design-review and stored in a cookie of this browser.
  async intercept(req, res, path) {
    if (!path.startsWith('/api/daylog/')) return false;
    const mode = reviewMode(req);
    if (mode === 'slow') await new Promise(resolve => setTimeout(resolve, 4000));
    if (mode === 'error') {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: '검수용 오류 상태예요. /design-review에서 "정상"으로 돌려주세요.' }));
      return true;
    }
    return false;
  },
});
const { query, users, objects } = backend;
const [salt, wave, day, fresh] = users;

const call = async (user, name, args = [], casts = {}) => {
  const values = args.map((_, i) => '$' + (i + 1) + (casts[i] || ''));
  const { rows } = await query(user ? 'authenticated' : 'service_role', user, `select public.daylog_${name}(${values.join(',')}) as r`, args);
  return rows[0]?.r;
};
const tryCall = async (label, fn) => { try { return await fn(); } catch (error) { console.warn('[review seed] skipped', label, '-', error.message); } };
const asset = name => readFile(new URL('../public/assets/daylog/' + name, import.meta.url));
const image = async (bucket, path, file) => {
  await query('postgres', null, 'insert into storage.objects values ($1,$2) on conflict do nothing', [bucket, path]);
  objects.set(bucket + '/' + path, await asset(file));
};

// Profiles and onboarding. 소금 and 물결 existed before Phase 6 (already onboarded); 하루 onboards with no records;
// new-member@review.test has not onboarded yet.
await call(salt, 'profile_save', ['소금 항해사', '서울의 숲과 골목을 잇는 항로를 만들어요.', true, true]);
await call(wave, 'profile_save', ['물결 탐험가', '하루의 작은 발견을 사진으로 남겨요.', true, true]);
await call(day, 'member_onboard', [JSON.stringify({ terms: true, privacy: true, marketing: false, nickname: '하루 선장', boatName: '하루의 첫 돛단배', design: 'white', interests: ['solo'], regions: [], })]);

// Courses by 소금 (published ×2, draft ×1).
const stops = list => list.map(([name, kind, address, latitude, longitude, stayMinutes, note]) => ({ name, kind, address, latitude, longitude, stayMinutes, note, images: [] }));
const courses = [
  { title: '성수, 천천히 걷는 하루', description: '붉은 벽돌 골목에서 커피를 마시고, 전시를 보고, 서울숲 그늘에서 하루를 마무리해요.', region: 'seongsu', themes: ['date', 'friends'], file: 'seongsu.webp',
    stops: stops([['서울숲 산책길', '산책', '서울특별시 성동구 뚝섬로 273', 37.5444, 127.0374, 40, '입구 은행나무길부터 걸어요.'],
      ['벽돌집 커피', '카페', '서울 성동구 연무장길 45', 37.5432, 127.0556, 45, '마당 자리를 골라요.'],
      ['성수 전시관', '전시', '서울 성동구 성수이로 78', 37.5447, 127.0560, 60, '평일 오후가 한산해요.']]) },
  { title: '종로 골목과 수성동 계곡', description: '오래된 한옥 골목을 지나 인왕산 아래 계곡까지 천천히 오르는 반나절 코스예요.', region: 'bukchon', themes: ['solo'], file: 'forest.webp',
    stops: stops([['통인시장', '시장', '서울 종로구 자하문로15길 18', 37.5810, 126.9698, 40, '엽전 도시락으로 점심을 해결해요.'],
      ['서촌 책방', '서점', '서울 종로구 자하문로7길 24', 37.5797, 126.9705, 30, ''],
      ['수성동 계곡', '산책', '서울 종로구 옥인동 185-3', 37.5847, 126.9644, 50, '해 질 무렵 빛이 좋아요.']]) },
];
const courseIds = [];
for (const [index, course] of courses.entries()) {
  const id = randomUUID(), cover = `${salt.id}/${id}/${randomUUID()}.webp`;
  await image('daylog-course-images', cover, course.file);
  const { file, ...data } = course;
  await tryCall('course ' + index, () => call(salt, 'save_course', [id, 0, JSON.stringify({ ...data, tags: [], cover, images: [] }), true]));
  courseIds.push(id);
}
const draftId = randomUUID();
await tryCall('draft', () => call(salt, 'save_course', [draftId, 0, JSON.stringify({ title: '한강 노을 자전거 (초안)', description: '', region: 'yeouido', themes: ['friends'], tags: [], images: [], stops: [] }), false]));
const slugs = (await query('postgres', null, 'select id::text, slug from public.courses where id = any($1::uuid[])', [courseIds])).rows;
const slug = id => slugs.find(row => row.id === id)?.slug;

// 물결: one completed voyage with a public journal, one voyage in progress, likes, bookmark, schedule, follow.
const completed = randomUUID(), active = randomUUID();
await tryCall('voyage complete', async () => {
  await call(wave, 'voyage_start', [completed, courseIds[0], null]);
  for (let position = 1; position <= 3; position++) await call(wave, 'visit_save', [completed, position, 0, randomUUID(), 'visited', ['은행나무가 노랗게 물들었어요.', '라테가 진했어요.', '조용한 전시였어요.'][position - 1], false, null, null, null], { 1: '::smallint' });
  await call(wave, 'voyage_status', [completed, 0, randomUUID(), 'completed']);
  await call(wave, 'journal_save', [completed, 0, randomUUID(), '성수에서 보낸 느린 오후', '숲에서 시작해 전시로 끝난 하루. 다음엔 해 질 무렵에 다시 걷고 싶어요.', null, true]);
});
await tryCall('voyage active', async () => {
  await call(wave, 'voyage_start', [active, courseIds[1], new Date().toISOString().slice(0, 10)]);
  await call(wave, 'visit_save', [active, 1, 0, randomUUID(), 'visited', '도시락 반찬을 골랐어요.', false, null, null, null], { 1: '::smallint' });
});
await tryCall('reactions', async () => {
  await call(wave, 'react', [slug(courseIds[0]), 'like', true]);
  await call(wave, 'react', [slug(courseIds[1]), 'bookmark', true]);
  const next = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await call(wave, 'schedule', [slug(courseIds[1]), next]);
});
const profileId = async user => (await query('postgres', null, 'select public_id::text as id from public.explorer_profiles where user_id=$1', [user.id])).rows[0]?.id;
const saltProfile = await profileId(salt), waveProfile = await profileId(wave);
await tryCall('social', async () => {
  await call(wave, 'follow', [saltProfile, true]);
  await call(salt, 'follow', [waveProfile, true]);
  await call(salt, 'journal_react', [completed, 'like', true]);
  await call(salt, 'journal_comment', [completed, randomUUID(), 'create', '서울숲 은행나무길 정말 좋죠! 다음 코스도 기대할게요.']);
});
await tryCall('notice', () => call(salt, 'admin_notice_save', [randomUUID(), JSON.stringify({ title: 'DAYLOG 화면 검수 기간 안내', body: '검수용 공지예요. 실제 서비스 공지가 아니에요.', published: true, startsOn: new Date().toISOString().slice(0, 10), endsOn: null })]));
await tryCall('featured', () => call(salt, 'admin_course_update', [courseIds[0], JSON.stringify({ official: true, featured: true, priority: 1, sources: [], checkedOn: new Date().toISOString().slice(0, 10) })]));

setReview({
  isolated: true,
  ids: { course: slug(courseIds[0]), completedVoyage: completed, activeVoyage: active, explorer: saltProfile },
  accounts: [
    { key: 'member', email: wave.email, label: '일반 회원 · 물결', description: '완료 항해·공개 일지·진행 중 항해·일정' },
    { key: 'creator', email: salt.email, label: '관리자 · 소금', description: '코스 2개+초안, 운영 관리 권한' },
    { key: 'empty', email: day.email, label: '기록 없는 회원 · 하루', description: '온보딩 완료, 기록 0개' },
    { key: 'new', email: fresh.email, label: '신규 회원', description: '온보딩 전(첫 출항 화면)' },
  ],
});
console.log(`\nDAYLOG design review (isolated data, not the real Supabase)\n  → ${backend.origin}/design-review\n  Ctrl+C to stop. All review data is discarded on exit.\n`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await backend.close(); process.exit(0); });
