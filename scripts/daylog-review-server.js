#!/usr/bin/env node
// Local design-review server: the real DAYLOG app on an isolated in-memory database with a fake Supabase.
//
//   npm run review            → http://127.0.0.1:4100/design-review
//   REVIEW_PORT=4200 npm run review
//
// Nothing here talks to the real Supabase. Review accounts, courses, voyages and journals live in memory and
// disappear when the process stops. The review hub and its account switching exist only in this process.
import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';

process.env.DAYLOG_DESIGN_REVIEW = '1';
process.env.DOTENV_CONFIG_PATH = '/dev/null';
delete process.env.VERCEL;
if (process.env.NODE_ENV === 'production') delete process.env.NODE_ENV;
for (const key of Object.keys(process.env)) {
  if (/^(SUPABASE_|KOPIS_|CULTURE_|TOUR_|TOURAPI_|SEOUL_|DAYLOG_(?:KAKAO_|VWORLD_|NOMINATIM_|OSRM_|MAP_TILE_))/.test(key)) delete process.env[key];
}

const { startDaylogBackend } = await import('./daylog-browser-fixture.js');
const { setReview } = await import('../lib/daylog-review.js');

const port = Number(process.env.REVIEW_PORT || 4100);
const reviewMode = req => (req.headers.cookie?.match(/(?:^|; )daylog_review_mode=([^;]*)/) || [])[1] || '';
const backend = await startDaylogBackend(7, {
  storyCourses: true,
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
const image = async (bucket, path, bytes) => {
  await query('postgres', null, 'insert into storage.objects values ($1,$2) on conflict do nothing', [bucket, path]);
  objects.set(bucket + '/' + path, bytes);
};

// Profiles and onboarding. 소금 and 물결 existed before Phase 6 (already onboarded); 하루 onboards with no records;
// new-member@review.test has not onboarded yet.
await call(salt, 'profile_save', ['소금 항해사', '서울의 숲과 골목을 잇는 항로를 만들어요.', true, true]);
await call(wave, 'profile_save', ['물결 탐험가', '하루의 작은 발견을 사진으로 남겨요.', true, true]);
await call(day, 'member_onboard', [JSON.stringify({ terms: true, privacy: true, marketing: false, nickname: '하루 선장', boatName: '하루의 첫 돛단배', design: 'white', interests: ['solo'], regions: [], })]);

// The isolated review can use project fixture images. They are illustrative.
const { presentationCourses: courses } = await import('./daylog-presentation-courses.js');
const courseIds = [];
for (const course of courses) {
  const id = randomUUID();
  const { file, stops, ...data } = course;
  const storeCoursePhoto = async (filename) => {
    const path = `${salt.id}/${id}/${randomUUID()}.webp`;
    await image('daylog-course-images', path, await asset(filename));
    return path;
  };
  const cover = await storeCoursePhoto(file);
  const places = [];
  for (const { file: photo, ...stop } of stops) {
    places.push({ ...stop, images: [await storeCoursePhoto(photo)] });
  }
  await call(salt, 'save_course', [id, 0, JSON.stringify({ ...data, description: data.description + ' 발표 검수용으로 예시 이미지를 사용합니다.', cover, images: [], stops: places }), true]);
  courseIds.push(id);
}
const draftId = randomUUID();
await tryCall('draft', () => call(salt, 'save_course', [draftId, 0, JSON.stringify({ title: '한강 노을 자전거 (초안)', description: '', region: 'yeouido', themes: ['friends'], tags: [], images: [], stops: [] }), false]));
const slugs = (await query('postgres', null, 'select id::text, slug from public.courses where id = any($1::uuid[])', [courseIds])).rows;
const slug = id => slugs.find(row => row.id === id)?.slug;

// 물결: one completed voyage with a public journal, one voyage in progress, likes, bookmark, schedule, follow.
const completed = randomUUID(), active = randomUUID();
const recordPhoto = async (voyage, position, file) => {
  const bytes = await asset(file);
  const photo = randomUUID();
  const digest = createHash('sha256').update(bytes).digest('hex');
  const path = await call(null, 'voyage_photo_reserve_deduplicated',
    [wave.id, voyage, position, photo, bytes.length, digest], { 2: '::smallint' });
  await image('daylog-voyage-photos', path, bytes);
  if (!await call(null, 'voyage_photo_ready', [wave.id, voyage, photo])) {
    throw new Error('Review voyage evidence could not be saved');
  }
  return photo;
};
await call(wave, 'voyage_start', [completed, courseIds[0], null]);
let coverPhoto;
for (const [index, stop] of courses[0].stops.entries()) {
  const photo = await recordPhoto(completed, index + 1, stop.file);
  coverPhoto ??= photo;
}
await call(wave, 'journal_save', [completed, 0, randomUUID(), '성수 항해 · 검수용 일지',
  '사진 방문과 자동 완료를 확인하는 격리 검수 기록이에요.', coverPhoto, true]);
await call(wave, 'voyage_start', [active, courseIds[1], new Date().toISOString().slice(0, 10)]);
await recordPhoto(active, 1, courses[1].stops[0].file);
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
await tryCall('notice', () => call(salt, 'admin_notice_save', [randomUUID(), JSON.stringify({ title: 'SAIL로 화면 검수 기간 안내', body: '검수용 공지예요. 실제 서비스 공지가 아니에요.', published: true, startsOn: new Date().toISOString().slice(0, 10), endsOn: null })]));
await tryCall('featured', () => call(salt, 'admin_course_update', [courseIds[0], JSON.stringify({ official: true, featured: true, priority: 1, sources: [], checkedOn: new Date().toISOString().slice(0, 10) })]));

setReview({
  isolated: true,
  ids: { course: slug(courseIds[0]), completedVoyage: completed, activeVoyage: active, explorer: saltProfile },
  accounts: [
    { key: 'member', email: wave.email, label: '일반 회원 · 물결', description: '완료 항해·공개 일지·진행 중 항해·일정' },
    { key: 'creator', email: salt.email, label: '관리자 · 소금', description: '코스 5개+초안, 운영 관리 권한' },
    { key: 'empty', email: day.email, label: '기록 없는 회원 · 하루', description: '온보딩 완료, 기록 0개' },
    { key: 'new', email: fresh.email, label: '신규 회원', description: '온보딩 전(첫 출항 화면)' },
  ],
});
console.log(`\nSAIL로 design review (isolated data, not the real Supabase)\n  → ${backend.origin}/design-review\n  Ctrl+C to stop. All review data is discarded on exit.\n`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await backend.close(); process.exit(0); });
