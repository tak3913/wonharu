// 운영자가 확인한 추천 데이트 코스(data/courses)를 원하루 하루 모양으로 바꾼다.
// 주소는 /day/<slug>, 칸마다 한줄평(코스 메모)과 이전 장소에서 걸어온 시간이 들어간다.
import { expired, seoulToday } from './curated-courses.js';
import { recommendation, recommendationSlugs } from './sailro-recommendations.js';
import { fitRange, MIN_RANGE, REVIEW_LIMIT } from '../public/js/wonharu/model.js';

const minutes = value => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
const cut = (text, max) => Array.from(String(text || '')).length > max ? Array.from(text).slice(0, max - 1).join('') + '…' : String(text || '');
const doodles = { 카페: 'coffee', '빵·커피': 'coffee', 산책: 'leaf', 전시: 'gallery', 점심: 'dinner', 저녁: 'dinner' };
const safeLink = url => typeof url === 'string' && /^https:\/\/(place\.map\.kakao\.com|map\.kakao\.com|map\.naver\.com)\//.test(url) ? url : null;

const forestCourseMedia = {
  '서울숲': { url: '/assets/daylog/forest.webp', type: 'image/webp', label: '산책 참고 이미지' },
  '블루보틀 성수 카페': { url: '/assets/wonharu/cafe.jpg', type: 'image/jpeg', label: '카페 참고 이미지' },
};

function toDay(slug, course) {
  const first = minutes(course.stops[0].arriveAt);
  const stops = course.stops.map((stop, i) => {
    const next = course.stops[i + 1];
    const start = minutes(stop.arriveAt);
    const end = next ? minutes(next.arriveAt) - (stop.walkMinutesToNext || 0) : first + course.totalDuration;
    const before = course.stops[i - 1];
    const media = slug === 'seongsu-forest-night-view' ? forestCourseMedia[stop.name] : null;
    return {
      id: slug + '-' + (i + 1), start, end: Math.max(end, start + 15), title: stop.kind || stop.name, place: stop.name,
      review: cut(stop.note, REVIEW_LIMIT), ...(media ? { media } : {}), link: safeLink(stop.kakaoPlaceUrl || stop.naverPlaceUrl),
      ...(doodles[stop.kind] ? { doodle: doodles[stop.kind] } : {}),
      ...(before?.walkMinutesToNext ? { transit: {
        mode: 'walk', minutes: before.walkMinutesToNext,
      } } : {}),
    };
  });
  return {
    id: slug, title: course.title, introduction: cut(course.summary, 140), location: slug.startsWith('mangwon-') ? '망원' : '성수',
    category: 'date', official: true,
    range: course.totalDuration >= MIN_RANGE ? { start: first, end: stops.at(-1).end } : fitRange(stops),
    stops, ...(course.validUntil ? { until: course.validUntil } : {}),
  };
}

const cache = new Map();
export function courseDay(slug, today = seoulToday()) {
  if (!recommendationSlugs.includes(slug)) return null;
  const course = recommendation(slug);
  if (!course || expired(course, today)) return null;
  if (!cache.has(slug)) cache.set(slug, toDay(slug, course));
  return cache.get(slug);
}
export const courseDays = (today = seoulToday()) => recommendationSlugs.map(slug => courseDay(slug, today)).filter(Boolean);
