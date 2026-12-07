import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { neighborhoods } from './sailro-flags.js';

// 세일로 검증용 운영 코스. 운영자가 data/courses/courses.json을 고치고 배포하면 반영된다.
// 필드 설명: data/courses/README.md. DB 코스(courses 테이블)와는 별개이며 DB를 바꾸지 않는다.
const DEFAULT_FILE = fileURLToPath(new URL('../data/courses/courses.json', import.meta.url));
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const eventPattern = /^(db:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|kopis:PF\d{6,}|culture:\d+)$/;
const placeHosts = { naverPlaceUrl: /(^|\.)naver\.(com|me)$/, kakaoPlaceUrl: /(^|\.)kakao\.com$/ };
const regionByNeighborhood = { seongsu: 'seongsu', 'yeonnam-mangwon': 'yeonnam' };

export const seoulToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now);
const validDate = value => typeof value === 'string' && datePattern.test(value) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
const https = (value, host) => {
  try { const url = new URL(value); return url.protocol === 'https:' && (!host || host.test(url.hostname)); } catch { return false; }
};
const image = value => typeof value === 'string' && (/^\/assets\/[\w./-]+\.(jpe?g|png|webp)$/i.test(value) || https(value));
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

// 잘못된 항목은 화면에 내보내지 않고, 이유를 사람이 읽을 수 있는 문장으로 돌려준다(테스트·빌드에서 확인).
export function validateCourse(course, index = 0) {
  const errors = [];
  const where = `코스 ${index + 1}(${course?.slug || '이름 없음'})`;
  const need = (ok, message) => { if (!ok) errors.push(`${where}: ${message}`); };
  if (!course || typeof course !== 'object') return [`${where}: 객체가 아닙니다.`];
  need(typeof course.slug === 'string' && slugPattern.test(course.slug) && course.slug.length <= 80, 'slug는 영문 소문자·숫자·하이픈만 씁니다.');
  need(course.voyageSlug === undefined || (typeof course.voyageSlug === 'string' && slugPattern.test(course.voyageSlug) && course.voyageSlug.length <= 96 && course.voyageSlug !== course.slug), 'voyageSlug는 게시된 회원 코스의 다른 slug를 사용합니다.');
  need(text(course.title, 60), 'title(1~60자)이 필요합니다.');
  need(text(course.summary, 140), 'summary(1~140자)가 필요합니다.');
  need(typeof course.published === 'boolean', 'published는 true 또는 false입니다.');
  need(['limited', 'permanent'].includes(course.type), "type은 'limited' 또는 'permanent'입니다.");
  if (course.type === 'limited') {
    need(course.eventId === undefined || (typeof course.eventId === 'string' && eventPattern.test(course.eventId)), 'eventId는 db:<uuid>, kopis:PF…, culture:<번호> 형식입니다(홈 행사 목록에 없는 행사면 비워 둡니다).');
    need(validDate(course.validUntil), 'limited 코스는 validUntil(YYYY-MM-DD, 보통 행사 종료일)이 필요합니다.');
    need(course.event && text(course.event.title, 80) && validDate(course.event.startDate) && validDate(course.event.endDate), 'limited 코스는 event.title, event.startDate, event.endDate가 필요합니다.');
  }
  if (course.validUntil !== undefined && course.type !== 'limited') need(validDate(course.validUntil), 'validUntil 형식은 YYYY-MM-DD입니다.');
  need(neighborhoods().some(item => item.id === course.neighborhood), `neighborhood는 ${neighborhoods().map(item => item.id).join(', ')} 중 하나입니다.`);
  need(Number.isInteger(course.totalDuration) && course.totalDuration > 0 && course.totalDuration <= 24 * 60, 'totalDuration은 분 단위 정수입니다.');
  need(Number.isInteger(course.budgetPerPerson) && course.budgetPerPerson >= 0, 'budgetPerPerson은 원 단위 정수입니다.');
  need(course.image === undefined || image(course.image), 'image는 /assets/… 경로 또는 https 주소입니다.');
  need(course.author === undefined || (course.author && text(course.author.name, 30) && (course.author.intro === undefined || text(course.author.intro, 80))), 'author는 { name(30자), intro(80자, 선택) }입니다.');
  need(course.featured === undefined || (Number.isInteger(course.featured) && course.featured >= 1 && course.featured <= 9), 'featured는 1~9 정수입니다(작을수록 홈 위쪽).');
  need(course.themes === undefined || (Array.isArray(course.themes) && course.themes.every(item => typeof item === 'string')), 'themes는 문자열 목록입니다.');
  const stops = Array.isArray(course.stops) ? course.stops : [];
  need(stops.length >= 1 && stops.length <= 8, 'stops는 1~8곳입니다.');
  stops.forEach((stop, position) => {
    const label = `장소 ${position + 1}`;
    need(stop?.order === position + 1, `${label}: order는 1부터 차례대로 씁니다.`);
    need(text(stop?.name, 60), `${label}: name이 필요합니다.`);
    need(text(stop?.kind, 20), `${label}: kind(예: 점심, 플리마켓, 카페)가 필요합니다.`);
    need(stop?.photo === undefined || stop.photo === '' || image(stop.photo), `${label}: photo는 /assets/… 경로 또는 https 주소입니다(사진이 없으면 비워 둡니다).`);
    need(timePattern.test(stop?.arriveAt || ''), `${label}: arriveAt은 HH:MM입니다.`);
    need(stop?.stayMinutes === undefined || (Number.isInteger(stop.stayMinutes) && stop.stayMinutes >= 15 && stop.stayMinutes <= 720), `${label}: stayMinutes는 15~720분 정수입니다.`);
    need(https(stop?.naverPlaceUrl, placeHosts.naverPlaceUrl) || https(stop?.kakaoPlaceUrl, placeHosts.kakaoPlaceUrl), `${label}: naverPlaceUrl 또는 kakaoPlaceUrl(https)이 필요합니다.`);
    for (const key of ['naverPlaceUrl', 'kakaoPlaceUrl']) need(stop?.[key] === undefined || stop[key] === '' || https(stop[key], placeHosts[key]), `${label}: ${key} 주소가 올바르지 않습니다.`);
    const last = position === stops.length - 1;
    need(last ? stop?.walkMinutesToNext == null : Number.isInteger(stop?.walkMinutesToNext) && stop.walkMinutesToNext >= 0, `${label}: walkMinutesToNext는 마지막 장소를 빼고 분 단위 정수입니다.`);
    need(validDate(stop?.lastVerifiedAt), `${label}: lastVerifiedAt(YYYY-MM-DD)이 필요합니다.`);
    if (stop?.alternative !== undefined) need(text(stop.alternative?.name, 60) && (!stop.alternative.url || https(stop.alternative.url)), `${label}: alternative는 { name, url(https) }입니다.`);
    need(stop?.note === undefined || text(stop.note, 120), `${label}: note(만든 사람의 한마디)는 120자 이내입니다.`);
    need(stop?.photos === undefined || (Array.isArray(stop.photos) && stop.photos.length <= 5 && stop.photos.every(image)), `${label}: photos는 사진 주소 5개 이내 목록입니다.`);
    const coords = stop?.lat !== undefined || stop?.lng !== undefined;
    if (coords) need(Number.isFinite(stop.lat) && Math.abs(stop.lat) <= 90 && Number.isFinite(stop.lng) && Math.abs(stop.lng) <= 180, `${label}: lat, lng는 숫자입니다.`);
  });
  return errors;
}

export function loadCourses(file = process.env.SAILRO_COURSES_FILE || DEFAULT_FILE) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.courses;
  if (!Array.isArray(list)) throw new Error('courses.json에는 courses 배열이 필요합니다.');
  const errors = list.flatMap((course, index) => validateCourse(course, index));
  const seen = new Set();
  for (const course of list) { if (seen.has(course?.slug)) errors.push(`slug 중복: ${course.slug}`); seen.add(course?.slug); }
  return { courses: list.filter((course, index) => validateCourse(course, index).length === 0), errors };
}

let cache;
function cached() {
  const file = String(process.env.SAILRO_COURSES_FILE || DEFAULT_FILE);
  if (cache?.file !== file) {
    try {
      const { courses, errors } = loadCourses(file);
      if (errors.length) console.error('[sailro courses] 잘못된 코스는 숨깁니다:\n' + errors.join('\n'));
      cache = { file, courses };
    } catch (error) {
      console.error('[sailro courses] 코스 파일을 읽지 못했습니다:', error.message);
      cache = { file, courses: [] };
    }
  }
  return cache.courses;
}

const showDrafts = () => process.env.SAILRO_INCLUDE_DRAFT_COURSES === '1' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
export const expired = (course, today = seoulToday()) => course.type === 'limited' && course.validUntil < today;
// 목록·검색·행사별 코스 수에 쓰는 공개 코스: 게시됐고, 기간 한정이면 validUntil이 지나지 않은 코스.
export function visibleCourses({ today = seoulToday() } = {}) {
  return cached().filter(course => (course.published || showDrafts()) && !expired(course, today));
}
// 상세 화면: 게시된 코스는 종료 후에도 저장·공유 링크가 깨지지 않도록 열어 두고 '종료됨'을 표시한다.
export function findCourse(slug, { includeUnlisted = false } = {}) {
  return cached().find(course => course.slug === slug && (course.published || includeUnlisted || showDrafts())) || null;
}
export function coursesByEvent(today) {
  const map = new Map();
  for (const course of visibleCourses({ today })) if (course.eventId) map.set(course.eventId, [...(map.get(course.eventId) || []), course]);
  return map;
}

export const wonLabel = value => value === 0 ? '무료' : value >= 10000 ? `약 ${Math.round(value / 1000) / 10}만원` : `약 ${value.toLocaleString('ko-KR')}원`;
export const durationLabel = value => `${value >= 60 ? Math.floor(value / 60) + '시간' : ''}${value % 60 ? ' ' + (value % 60) + '분' : ''}`.trim();
export const timetableText = course => course.stops.map(stop => `${stop.arriveAt} ${stop.kind}${stop.kind === stop.name ? '' : `(${stop.name})`}`).join(' → ');
export const summaryText = course => `총 ${durationLabel(course.totalDuration)} · 1인 ${wonLabel(course.budgetPerPerson)} · 장소 ${course.stops.length}곳`;

// 기존 코스 찾기(/discover) 카드 형식으로 바꾼다. 좋아요·완주 수는 없다.
export function toCatalogCourse(course) {
  return {
    id: 'curated:' + course.slug, slug: course.slug, title: course.title, description: course.summary,
    region: course.region || regionByNeighborhood[course.neighborhood], themes: course.themes || ['date'],
    image: course.image || course.stops.find(stop => stop.photo)?.photo || null, author: '세일로 운영팀', official: true,
    duration: course.totalDuration, likes: 0, bookmarks: 0, completions: 0, featured: false, featurePriority: 0,
    publishedAt: course.lastVerifiedAt || course.stops[0].lastVerifiedAt, source: 'curated',
    stops: course.stops.map(stop => ({ name: stop.name, kind: stop.kind, image: stop.photo, visitTime: stop.arriveAt, note: '' })),
  };
}

// 홈 카드·숏츠(SAIL Story) 재생기에 쓰는 형식. DB 코스(present())와 같은 이름의 필드를 쓴다.
export function toStoryCourse(course, today = seoulToday()) {
  const hood = neighborhoods().find(item => item.id === course.neighborhood);
  const opens = course.event?.startDate > today ? course.event.startDate : null;
  return {
    slug: course.slug, title: course.title, summary: course.summary, source: 'curated',
    author: course.author?.name || '세일로 에디터', authorIntro: course.author?.intro || '',
    image: course.image || course.stops.find(stop => stop.photo)?.photo || null, area: hood?.label || '', neighborhood: course.neighborhood,
    upcoming: Boolean(opens), opensOn: opens, opensInDays: opens ? Math.round((Date.parse(opens) - Date.parse(today)) / 86400000) : null,
    duration: course.totalDuration, budget: course.budgetPerPerson, stopCount: course.stops.length,
    featured: course.featured || null, likes: 0, bookmarks: 0, completions: 0,
    event: course.event ? { id: course.eventId, title: course.event.title, startDate: course.event.startDate, endDate: course.event.endDate } : null,
    experienceUrl: '/courses/' + course.slug, detailUrl: '/courses/' + course.slug,
    stops: course.stops.map(stop => ({ name: stop.name, kind: stop.kind, note: stop.note || '', image: stop.photo || null,
      images: [stop.photo, ...(stop.photos || [])].filter(Boolean), latitude: stop.lat ?? null, longitude: stop.lng ?? null, visitTime: stop.arriveAt })),
  };
}
