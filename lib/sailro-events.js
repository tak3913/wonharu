import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serviceClient, supabaseFor } from './supabase.js';

// 세일로 익명 행동 기록. 저장 위치:
//  - 기본: Supabase sailro_events 테이블. service_role 키가 있으면 그 키로, 없으면 공개 키로 '추가만' 한다
//    (공개 키 추가 권한: supabase/migrations/20261211_sailro_events_insert.sql, 읽기는 여전히 막혀 있다)
//  - 로컬·테스트: 테이블이 없거나 키가 없으면 .runtime/sailro-events.ndjson (SAILRO_EVENTS_SINK=file 이면 항상 파일)
export const EVENT_NAMES = Object.freeze(['event_view', 'course_view', 'course_save_dated', 'course_save_undated', 'course_share_kakao', 'course_share_copy',
  'shared_link_open', 'trip_start', 'stop_check', 'trip_complete', 'visit_survey', 'journal_publish']);
export const EVENTS_FILE = process.env.SAILRO_EVENTS_FILE || fileURLToPath(new URL('../.runtime/sailro-events.ndjson', import.meta.url));
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const eventId = /^(db:[0-9a-f-]{36}|kopis:PF\d{6,}|culture:\d+)$/;
const date = /^\d{4}-\d{2}-\d{2}$/;
const fields = {
  flow: value => value === 'voyage',
  neighborhood: value => value === null || /^[a-z-]{2,40}$/.test(value),
  source: value => ['home', 'event', 'share', 'plans', 'direct'].includes(value),
  date: value => date.test(value),
  loggedIn: value => typeof value === 'boolean',
  stopOrder: value => Number.isInteger(value) && value >= 1 && value <= 20,
  visited: value => Number.isInteger(value) && value >= 0 && value <= 20,
  total: value => Number.isInteger(value) && value >= 1 && value <= 20,
  answer: value => ['visited', 'partial', 'missed'].includes(value),
  memo: value => typeof value === 'string' && value.length <= 300,
  plannedDate: value => date.test(value),
};

// 잘못된 값은 버리고, 허용한 키만 남긴다. 이름이나 익명 ID가 틀리면 null.
export function normalizeEvent(body) {
  if (!body || typeof body !== 'object' || !EVENT_NAMES.includes(body.name)) return null;
  if (typeof body.anonId !== 'string' || !/^[0-9a-z-]{8,64}$/.test(body.anonId)) return null;
  const input = body.props && typeof body.props === 'object' ? body.props : {};
  const props = {};
  for (const [key, valid] of Object.entries(fields)) if (input[key] !== undefined && valid(input[key])) props[key] = typeof input[key] === 'string' ? input[key].trim() : input[key];
  const row = {
    anon_id: body.anonId, name: body.name,
    course_id: typeof input.courseId === 'string' && slug.test(input.courseId) && input.courseId.length <= 96 ? input.courseId : null,
    event_id: typeof input.eventId === 'string' && eventId.test(input.eventId) ? input.eventId : null,
    share_id: typeof input.shareId === 'string' && /^[0-9a-z]{4,16}$/.test(input.shareId) ? input.shareId : null,
    props,
  };
  if (body.name !== 'event_view' && !row.course_id) return null;
  if (body.name === 'event_view' && !row.event_id) return null;
  return row;
}

// Vercel 빌드 중 테스트(test:ci, NODE_ENV=test)는 VERCEL=1이어도 운영으로 보지 않는다.
const production = () => process.env.NODE_ENV === 'production' || (Boolean(process.env.VERCEL) && process.env.NODE_ENV !== 'test');
async function toFile(row) {
  await mkdir(path.dirname(EVENTS_FILE), { recursive: true });
  await appendFile(EVENTS_FILE, JSON.stringify({ ...row, created_at: new Date().toISOString() }) + '\n');
}
export async function recordEvent(row) {
  if (process.env.SAILRO_EVENTS_SINK === 'file' && !production()) return toFile(row);
  const client = serviceClient() || supabaseFor();
  if (client) {
    const { error } = await client.from('sailro_events').insert(row);
    if (!error) return;
    if (production()) throw new Error('sailro_events insert failed: ' + (error.code || error.message));
  } else if (production()) throw new Error('Supabase 설정이 없어 행동 기록을 저장하지 못했습니다.');
  return toFile(row);
}

// 코스별 퍼널(열람 → 날짜 저장 → 공유 → 공유 링크 열림 → 출발 → 완료). DB 뷰 sailro_course_funnel과 같은 계산.
export function funnel(rows) {
  const byCourse = new Map();
  const add = (course, key, value) => {
    if (!byCourse.has(course)) byCourse.set(course, { viewed: new Set(), saved_with_date: new Set(), shared: new Set(), share_links: new Set(), shared_link_opened: new Set(), trip_started: new Set(), trip_completed: new Set(), surveyed: new Set(), photo_visitors: new Set(), journals_published: new Set() });
    byCourse.get(course)[key].add(value);
  };
  for (const row of rows) {
    if (!row.course_id) continue;
    const map = { course_view: 'viewed', course_save_dated: 'saved_with_date', shared_link_open: 'shared_link_opened', trip_start: 'trip_started', trip_complete: 'trip_completed', visit_survey: 'surveyed', journal_publish: 'journals_published' };
    if (map[row.name]) add(row.course_id, map[row.name], row.anon_id);
    if (row.name === 'stop_check' && row.props?.flow === 'voyage') add(row.course_id, 'photo_visitors', row.anon_id);
    if (['course_share_kakao', 'course_share_copy'].includes(row.name)) { add(row.course_id, 'shared', row.anon_id); if (row.share_id) add(row.course_id, 'share_links', row.share_id); }
  }
  return [...byCourse].map(([course_id, sets]) => ({ course_id, ...Object.fromEntries(Object.entries(sets).map(([key, set]) => [key, set.size])) }))
    .sort((a, b) => b.viewed - a.viewed);
}
