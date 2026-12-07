export const visibilityLabels = Object.freeze({
  private: '나만 보기',
  unlisted: '링크로 공유',
  public: '홈에 공개',
});

export const DAY_MINUTES = 1440;
export const INTRO_LIMIT = 140;
export const MAX_STOPS = 12;
export const MAX_STOP_MEDIA = 4;
export const MAX_DAY_MEDIA = 20;
export const CLIP_SECONDS = 3;
export const VIDEO_LIMIT = 3 * 1024 * 1024;

export const themes = {
  date: { label: '데이트 코스', filter: '데이트', palette: [['분홍', '#eb77a4'], ['주황', '#ee9c3d'], ['풀잎', '#78b768'], ['하늘', '#6c9fdf'], ['보라', '#aa86d3'], ['노랑', '#efc346']], stickers: ['heart', 'spark'] },
  dog: { label: '댕댕이와의 원하루', filter: '댕댕이', palette: [['풀잎', '#83aa62'], ['캐러멜', '#c49358'], ['하늘', '#719aaf'], ['노랑', '#e8be62'], ['살구', '#cf897a'], ['라벤더', '#a896c5']], stickers: ['paw', 'leaf'] },
  solo: { label: '혼자 보낸 하루', filter: '혼자서', palette: [['라벤더', '#9789cc'], ['민트', '#84b9a6'], ['살구', '#e4ad72'], ['하늘', '#77a4ce'], ['분홍', '#dc91ac'], ['연두', '#adbb78']], stickers: ['coffee', 'spark'] },
  friends: { label: '친구랑', filter: '친구랑', palette: [['풀잎', '#83aa62'], ['살구', '#e4ad72'], ['보라', '#aa86d3'], ['하늘', '#6c9fdf'], ['분홍', '#eb77a4'], ['노랑', '#efc346']], stickers: ['spark', 'leaf'] },
  everyday: { label: '일상', filter: '일상', palette: [['민트', '#79ada0'], ['노랑', '#e7b46b'], ['분홍', '#c78eb1'], ['하늘', '#729dcc'], ['연두', '#adc87b'], ['살구', '#df9a7e']], stickers: ['spark', 'leaf'] },
};
export function matchesWeeknight(stops, date) {
  if (date) {
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    if (weekday === 0 || weekday === 6) return false;
  }
  return stops.some(stop => Math.min(1440, stop.end) - Math.max(1080, stop.start) >= 30);
}

export const themeFor = category => Object.hasOwn(themes, category) ? themes[category] : themes.everyday;
export const stickerLabels = { heart: '하트', spark: '반짝이', paw: '발자국', leaf: '잎사귀', coffee: '커피' };
export function stopColor(theme, stop, index) {
  return theme.palette[stop.color ?? index % theme.palette.length][1];
}
// 시각은 하루 시간선의 분(0~2880)이다. 자정을 넘는 원(예: 20:00~02:00)은 1440을 넘는 값으로 이어 붙인다.
export const time = minute => {
  const clock = ((minute % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  if (minute > 0 && clock === 0) return '24:00';
  return [Math.floor(clock / 60), clock % 60].map(n => String(n).padStart(2, '0')).join(':');
};
export const clockValue = minute => time(minute % DAY_MINUTES === 0 && minute > 0 ? 0 : minute);

// 원의 시작과 끝. 없으면 0시~24시 한 바퀴(예전 하루와 같음).
export const MIN_RANGE = 180;
export const FULL_RANGE = Object.freeze({ start: 0, end: DAY_MINUTES });
export const DEFAULT_RANGE = Object.freeze({ start: 600, end: 1320 });
export function validRange(range) {
  if (!range || typeof range !== 'object') return false;
  const { start, end } = range;
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < DAY_MINUTES
    && end - start >= MIN_RANGE && end - start <= DAY_MINUTES;
}
export const rangeOf = day => validRange(day?.range) ? { start: day.range.start, end: day.range.end } : { ...FULL_RANGE };
export const fullDay = range => range.end - range.start === DAY_MINUTES;
export const insideRange = (range, stop) => stop.start >= range.start && stop.end <= range.end;
// 일정에 딱 맞는 원: 첫 일정 시작 정시부터 마지막 일정 끝 정시까지, 최소 3시간.
export function fitRange(stops) {
  if (!stops.length) return { ...DEFAULT_RANGE };
  let start = Math.floor(Math.min(...stops.map(stop => stop.start)) / 60) * 60;
  let end = Math.ceil(Math.max(...stops.map(stop => stop.end)) / 60) * 60;
  if (end - start < MIN_RANGE) end = start + MIN_RANGE;
  if (end - start >= DAY_MINUTES) return { ...FULL_RANGE };
  if (start >= DAY_MINUTES) { start -= DAY_MINUTES; end -= DAY_MINUTES; }
  return { start, end };
}
// 일정이 원 밖으로 나가면 원을 넓힌다. 하루를 넘으면 0시~24시로 돌아간다.
export function widenRange(range, stops) {
  if (!validRange(range)) return null;
  const all = [range, ...stops];
  const start = Math.floor(Math.min(...all.map(item => item.start)) / 60) * 60;
  const end = Math.ceil(Math.max(...all.map(item => item.end)) / 60) * 60;
  if (start === range.start && end === range.end) return range;
  return end - start >= DAY_MINUTES || start < 0 ? null : { start, end };
}

// 그림일기: 이전 장소에서 온 방법과 한줄평.
export const REVIEW_LIMIT = 60;
export const TRANSIT_NOTE_LIMIT = 60;
export const transitModes = { walk: ['도보', 'walk'], subway: ['지하철', 'subway'], bus: ['버스', 'bus'], taxi: ['택시', 'taxi'], car: ['자동차', 'car'], bike: ['자전거', 'bike'] };
export const transitLabel = transit => {
  if (!transit) return '';
  const mode = transitModes[transit.mode]?.[0] || '';
  return [mode, Number.isInteger(transit.minutes) ? transit.minutes + '분' : ''].filter(Boolean).join(' ');
};
export const minuteAt = value => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(value)
  ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
export const ordered = stops => [...stops].sort((a, b) => a.start - b.start);
export const durationOf = stops => stops.length ? stops.at(-1).end - stops[0].start : 0;
export function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60), remainder = minutes % 60;
  return [hours ? hours + '시간' : '', remainder ? remainder + '분' : ''].filter(Boolean).join(' ');
}


export function movementAdvice(previous, next) {
  if (!Number.isInteger(next.transit?.minutes)) return '이동 시간 미확인';
  const shortage = next.transit.minutes - (next.start - previous.end);
  return shortage > 0 ? `이동에 ${shortage}분 더 필요해요` : `이동 ${next.transit.minutes}분 · 시간 충분`;
}

export const validDate = value => typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const attachmentsFor = stop => stop.attachments ?? (stop.media ? [{ id: stop.id, ...stop.media }] : []);
export const representativeMedia = stop => attachmentsFor(stop).at(-1);
export const dateLabel = value => value ? value.replaceAll('-', '.') : '';

export function hasLocation(stop) {
  return Number.isFinite(stop?.latitude) && Math.abs(stop.latitude) <= 90
    && Number.isFinite(stop?.longitude) && Math.abs(stop.longitude) <= 180;
}

export function stopsToFollow(stops, newId) {
  return stops.map(stop => {
    const { start, end, title, place, latitude, longitude, transit } = stop;
    return { id: newId(), start, end, title, place, media: null, ...(hasLocation(stop) ? { latitude, longitude } : {}), ...(transit ? { transit } : {}) };
  });
}

const photo = url => ({ type: 'image/webp', url });
const shot = name => ({ type: 'image/jpeg', url: '/assets/wonharu/' + name + '.jpg' });
export const samples = [
  {
    id: 'seongsu-saturday', title: '성수에서 보낸 토요일', location: '성수', category: 'date', sample: true, initial: 'cafe', range: { start: 780, end: 1260 },
    stops: [
      { id: 'gallery', start: 840, end: 960, title: '전시', place: '성수 전시장', doodle: 'gallery', media: photo('/assets/daylog/gallery.webp'), review: '조명 방이 제일 좋았어요. 평일 오후가 한산해요.', transit: { mode: 'subway', minutes: 10, note: '성수역 3번 출구에서 걸어서 5분' } },
      { id: 'cafe', start: 960, end: 1020, title: '카페', place: '성수 카페', doodle: 'coffee', media: shot('cafe'), review: '창가 자리가 금방 차요.', transit: { mode: 'walk', minutes: 7, note: '전시장에서 연무장길 방향' } },
      { id: 'walk', start: 1020, end: 1080, title: '산책', place: '서울숲', doodle: 'leaf', media: photo('/assets/daylog/forest.webp'), review: '해 질 무렵 은행나무길이 예뻐요.', transit: { mode: 'walk', minutes: 12 } },
      { id: 'dinner', start: 1080, end: 1200, title: '저녁', place: '성수 골목', doodle: 'dinner', media: shot('dinner'), review: '주말 저녁은 예약하고 가세요.', transit: { mode: 'walk', minutes: 10, note: '서울숲 4번 출구 쪽 골목' } },
    ],
  },
  {
    id: 'solo-sunday', title: '혼자 보낸 일요일', location: '연남', category: 'solo', sample: true, range: { start: 540, end: 1200 },
    stops: [
      { id: 'walk', start: 600, end: 750, title: '동네 산책', place: '연남동', doodle: 'leaf', media: photo('/assets/daylog/yeonnam.webp') },
      { id: 'cafe', start: 810, end: 960, title: '커피 한 잔', place: '', doodle: 'coffee', media: shot('cafe') },
      { id: 'river', start: 990, end: 1140, title: '물가 걷기', place: '한강', doodle: 'leaf', media: photo('/assets/daylog/river.webp') },
    ],
  },
  {
    id: 'dog-day', title: '댕댕이와의 원하루', location: '서울', category: 'dog', sample: true, cover: shot('dog-walk'), range: { start: 420, end: 1080 },
    stops: [
      { id: 'dog-walk', start: 480, end: 570, title: '아침 산책', place: '우리 동네', doodle: 'paw', media: shot('dog-walk') },
      { id: 'dog-cafe', start: 660, end: 780, title: '반려견 동반 카페', short: '동반 카페', place: '동네 테라스 카페', doodle: 'coffee', media: shot('dog-cafe') },
      { id: 'dog-park', start: 900, end: 1020, title: '공원', place: '동네 공원', doodle: 'leaf', media: shot('dog-park') },
    ],
  },
  {
    id: 'seongsu-one-day', title: '성수 원하루', location: '성수', category: 'date', sample: true, hidden: true, range: { start: 780, end: 1140 },
    introduction: '서울숲을 천천히 걷고 커피 한 잔, 응봉산에서 저녁 풍경까지 보는 일정 예시.',
    cover: photo('/assets/daylog/forest.webp'),
    stops: [
      { id: 'forest', start: 800, end: 920, title: '서울숲 산책', place: '서울숲', latitude: 37.5446, longitude: 127.0379, doodle: 'leaf', media: photo('/assets/daylog/forest.webp') },
      { id: 'coffee', start: 930, end: 1010, title: '커피 한 잔', place: '블루보틀 성수 카페', doodle: 'coffee', media: shot('cafe'), transit: { mode: 'walk', minutes: 10 } },
      { id: 'view', start: 1050, end: 1110, title: '응봉산 야경', place: '응봉산 팔각정', latitude: 37.54827, longitude: 127.02955, transit: { mode: 'subway', minutes: 25, note: '뚝섬역에서 응봉역, 내려서 계단길 15분' } },
    ],
  },
  {
    id: 'seongsu-hogwarts-day', title: '성수 호그와트 원하루', location: '성수', category: 'date', sample: true, hidden: true, range: { start: 660, end: 1200 },
    introduction: '호그와트 특별전을 둘러보고 서울숲을 걷는 날의 일정 예시.',
    cover: photo('/assets/courses/recommendations/seongsu-harry-potter-hogwarts.webp'),
    stops: [
      { id: 'lunch', start: 690, end: 765, title: '점심', place: '쵸리상경 성수점' },
      { id: 'exhibit', start: 780, end: 950, title: '호그와트 특별전', place: '더서울라이티움', doodle: 'gallery' },
      { id: 'forest', start: 960, end: 1040, title: '서울숲 산책', place: '서울숲', latitude: 37.5446, longitude: 127.0379, doodle: 'leaf', media: photo('/assets/daylog/forest.webp') },
      { id: 'dinner', start: 1050, end: 1140, title: '저녁', place: '미쁘동 서울숲' },
    ],
  },
];
