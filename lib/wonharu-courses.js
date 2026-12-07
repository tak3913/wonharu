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

const forestLocations = {
  '난포': { latitude: 37.54703, longitude: 127.04267 },
  '서울숲': { latitude: 37.5446, longitude: 127.0379, infoUrl: 'https://parks.seoul.go.kr/park/detailView.do?pIdx=5' },
  '블루보틀 성수 카페': { latitude: 37.54809189, longitude: 127.04564667, infoUrl: 'https://kr.bluebottlecoffee.com/blogs/locator/bluebottle-seongsu-cafe' },
  '응봉산 팔각정': { latitude: 37.54827, longitude: 127.02955, infoUrl: 'https://sd.go.kr/eungbong/contents.do?key=2548' },
};

const hogwartsTicket = 'https://nol.yanolja.com/ticket/products/26015306';
const perfumeTicket = 'https://feverup.com/m/136419';
const officialStops = {
  '더서울라이티움 · 해리포터 호그와트 특별전': {
    latitude: 37.54576, longitude: 127.04252, infoUrl: hogwartsTicket,
    hours: '10:00–19:00 · 입장 마감 18:00',
    price: 'NOL 프리미엄 랜덤 키링 권종 기준 35,000원 · 판매가와 기간은 예매처 확인',
    booking: '입장권 예매 안내 (선착순 입장)',
  },
  '성수향수공방 뤼미에르퍼퓸 성수': {
    infoUrl: perfumeTicket, price: 'Fever 조향 체험 35,000원부터', booking: '예매처에서 체험 시간 선택',
  },
  '서울숲 곤충식물원': { infoUrl: 'https://parks.seoul.go.kr/park/detailView.do?pIdx=5' },
};

const courseGuide = {
  'seongsu-forest-night-view': { budgetPerPerson: 35000, cost: '편집팀 예산 1인 약 35,000원 (점심·카페 포함)', booking: '서울숲 일반 산책은 예약 없이 이용 · 식당과 카페는 장소별 안내 확인', setting: '실내 식사·카페, 야외 산책·야경' },
  'seongsu-winter-indoor': { cost: '1인 35,000원부터 (향수 체험만, 식사·사진관 별도)', booking: '뤼미에르퍼퓸 성수 · 체험 시간 예매', setting: '실내 위주' },
  'seongsu-harry-potter-hogwarts': { cost: '전시 1인 35,000원 (NOL 프리미엄 랜덤 키링 권종 기준, 식사 별도)', booking: '해리포터 특별전 · 입장권 판매와 방문 가능일은 공식 예매처 확인', setting: '실내 전시·식사, 야외 산책' },
};

function toDay(slug, course) {
  const isForestCourse = slug === 'seongsu-forest-night-view';
  const first = minutes(course.stops[0].arriveAt);
  const stops = course.stops.map((stop, i) => {
    const next = course.stops[i + 1];
    const start = minutes(stop.arriveAt);
    const beforeNext = next ? minutes(next.arriveAt) - (stop.walkMinutesToNext || 0) : first + course.totalDuration;
    const end = stop.stayMinutes ? Math.min(start + stop.stayMinutes, beforeNext)
      : next ? Math.floor(beforeNext / 5) * 5 : beforeNext;
    const before = course.stops[i - 1];
    const media = isForestCourse ? forestCourseMedia[stop.name] : null;
    return {
      ...(Number.isFinite(stop.lat) && Number.isFinite(stop.lng) ? { latitude: stop.lat, longitude: stop.lng } : {}),
      id: slug + '-' + (i + 1), start, end: Math.max(end, start + 15), title: stop.kind || stop.name, place: stop.name,
      review: cut(stop.note, REVIEW_LIMIT), ...forestLocations[stop.name], ...officialStops[stop.name], ...(media ? { media } : {}), link: safeLink(stop.kakaoPlaceUrl || stop.naverPlaceUrl),
      ...(doodles[stop.kind] ? { doodle: doodles[stop.kind] } : {}),
      ...(before?.walkMinutesToNext ? { transit: {
        mode: 'walk', minutes: before.walkMinutesToNext,
      } } : {}),
    };
  });
  return {
    id: slug, title: course.title, introduction: cut(course.summary, 140), location: slug.startsWith('mangwon-') ? '망원' : '성수',
    category: 'date', official: true, ...(course.indoor === true ? { indoor: true } : {}),
    ...(courseGuide[slug] ? { guide: courseGuide[slug] } : {}),
    ...(course.event?.startDate ? { availableFrom: course.event.startDate } : {}),
    range: course.totalDuration >= MIN_RANGE ? { start: first, end: stops.at(-1).end } : fitRange(stops),
    stops, ...(course.validUntil ? { until: course.validUntil } : {}),
  };
}

const cityWalks = [
  {
    id: 'gwanghwamun-free-exhibition-walk', title: '광화문 무료 전시와 야간 산책', category: 'friends', location: '광화문', official: true,
    introduction: '화~일 오후, 서울역사박물관 상설전시를 본 뒤 광화문광장과 청계천을 걸어요.',
    guide: { cost: '1인 0원 (상설전시·산책 기준, 교통비 제외)', booking: '상설전시 자유 관람 · 휴관일은 박물관에서 확인', setting: '실내 전시, 야외 광장과 산책로' },
    stops: [
      { id: 'museum', start: 960, end: 1035, title: '무료 상설전시', place: '서울역사박물관', doodle: 'gallery', hours: '화~일 09:00–18:00 · 입장 마감 17:30', price: '상설전시 무료', infoUrl: 'https://museum.seoul.go.kr/www/guide/reserveInfo.jsp?sso=ok', latitude: 37.57048, longitude: 126.97053 },
      { id: 'gwanghwamun', start: 1050, end: 1095, title: '광장 산책', place: '광화문광장', infoUrl: 'https://gwanghwamun.seoul.go.kr/', latitude: 37.571625, longitude: 126.976768 },
      { id: 'stream', start: 1110, end: 1170, title: '청계천 밤 산책', place: '청계광장', infoUrl: 'https://www.sisul.or.kr/open_content/cheonggye/', latitude: 37.569204, longitude: 126.977633 },
    ],
  },
  {
    id: 'yeouido-after-work-walk', title: '여의도 퇴근 후 2시간', category: 'friends', location: '여의도', official: true,
    introduction: '평일 저녁, 여의도공원에서 만나 한강까지 천천히 걸어요.',
    guide: { cost: '1인 0원 (공원 산책 기준, 식사·교통비 제외)', booking: '일반 산책은 자유 이용 · 행사 때 동선은 공식 안내 확인', setting: '야외 공원·한강 산책' },
    stops: [
      { id: 'park', start: 1110, end: 1155, title: '공원 산책', place: '여의도공원', doodle: 'leaf', hours: '상시 개방', infoUrl: 'https://parks.seoul.go.kr/story/news/detailView.do?bIdx=3270&key=2604070028', latitude: 37.52652, longitude: 126.92277 },
      { id: 'river', start: 1170, end: 1230, title: '한강 저녁 산책', place: '여의도한강공원', infoUrl: 'https://hangang.seoul.go.kr/www/contents/669.do?mid=475', latitude: 37.52855, longitude: 126.93420 },
    ],
  },
];
for (const day of cityWalks) day.range = fitRange(day.stops);

const cache = new Map();
export function courseDay(slug, today = seoulToday()) {
  if (!recommendationSlugs.includes(slug)) return cityWalks.find(day => day.id === slug) || null;
  const course = recommendation(slug);
  if (!course || expired(course, today)) return null;
  if (!cache.has(slug)) cache.set(slug, toDay(slug, course));
  return cache.get(slug);
}
export const courseDays = (today = seoulToday()) => [...recommendationSlugs.map(slug => courseDay(slug, today)).filter(Boolean), ...cityWalks];
