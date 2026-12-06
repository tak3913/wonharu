export const DAY_MINUTES = 1440;
export const MAX_STOPS = 12;
export const MAX_STOP_MEDIA = 4;
export const MAX_DAY_MEDIA = 20;
export const CLIP_SECONDS = 3;
export const VIDEO_LIMIT = 3 * 1024 * 1024;

export const themes = {
  date: { label: '데이트 코스', filter: '데이트', palette: [['분홍', '#eb77a4'], ['주황', '#ee9c3d'], ['풀잎', '#78b768'], ['하늘', '#6c9fdf'], ['보라', '#aa86d3'], ['노랑', '#efc346']], stickers: ['heart', 'spark'] },
  dog: { label: '댕댕이와의 원하루', filter: '댕댕이', palette: [['풀잎', '#83aa62'], ['캐러멜', '#c49358'], ['하늘', '#719aaf'], ['노랑', '#e8be62'], ['살구', '#cf897a'], ['라벤더', '#a896c5']], stickers: ['paw', 'leaf'] },
  solo: { label: '혼자 보낸 하루', filter: '혼자서', palette: [['라벤더', '#9789cc'], ['민트', '#84b9a6'], ['살구', '#e4ad72'], ['하늘', '#77a4ce'], ['분홍', '#dc91ac'], ['연두', '#adbb78']], stickers: ['coffee', 'spark'] },
  everyday: { label: '일상', filter: '일상', palette: [['민트', '#79ada0'], ['노랑', '#e7b46b'], ['분홍', '#c78eb1'], ['하늘', '#729dcc'], ['연두', '#adc87b'], ['살구', '#df9a7e']], stickers: ['spark', 'leaf'] },
};
export const themeFor = category => Object.hasOwn(themes, category) ? themes[category] : themes.everyday;
export const stickerLabels = { heart: '하트', spark: '반짝이', paw: '발자국', leaf: '잎사귀', coffee: '커피' };
export function stopColor(theme, stop, index) {
  return theme.palette[stop.color ?? index % theme.palette.length][1];
}
export const time = minute => [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
export const minuteAt = value => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(value)
  ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
export const ordered = stops => [...stops].sort((a, b) => a.start - b.start);
export const validDate = value => typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const attachmentsFor = stop => stop.attachments ?? (stop.media ? [{ id: stop.id, ...stop.media }] : []);
export const dateLabel = value => value ? value.replaceAll('-', '.') : '';

export function stopsToFollow(stops, newId) {
  return stops.map(({ start, end, title, place }) => ({ id: newId(), start, end, title, place, media: null }));
}

const photo = url => ({ type: 'image/webp', url });
const shot = name => ({ type: 'image/jpeg', url: '/assets/wonharu/' + name + '.jpg' });
export const samples = [
  {
    id: 'seongsu-saturday', title: '성수에서 보낸 토요일', location: '성수', category: 'date', sample: true, initial: 'cafe',
    stops: [
      { id: 'gallery', start: 840, end: 960, title: '전시', place: '성수 전시장', doodle: 'gallery', media: photo('/assets/daylog/gallery.webp') },
      { id: 'cafe', start: 960, end: 1020, title: '카페', place: '성수 카페', doodle: 'coffee', media: shot('cafe') },
      { id: 'walk', start: 1020, end: 1080, title: '산책', place: '서울숲', doodle: 'leaf', media: photo('/assets/daylog/forest.webp') },
      { id: 'dinner', start: 1080, end: 1200, title: '저녁', place: '성수 골목', doodle: 'dinner', media: shot('dinner') },
    ],
  },
  {
    id: 'solo-sunday', title: '혼자 보낸 일요일', location: '연남', category: 'solo', sample: true,
    stops: [
      { id: 'walk', start: 600, end: 750, title: '동네 산책', place: '연남동', doodle: 'leaf', media: photo('/assets/daylog/yeonnam.webp') },
      { id: 'cafe', start: 810, end: 960, title: '커피 한 잔', place: '', doodle: 'coffee', media: shot('cafe') },
      { id: 'river', start: 990, end: 1140, title: '물가 걷기', place: '한강', doodle: 'leaf', media: photo('/assets/daylog/river.webp') },
    ],
  },
  {
    id: 'dog-day', title: '댕댕이와의 원하루', location: '서울', category: 'dog', sample: true, cover: shot('dog-walk'),
    stops: [
      { id: 'dog-walk', start: 480, end: 570, title: '아침 산책', place: '우리 동네', doodle: 'paw', media: shot('dog-walk') },
      { id: 'dog-cafe', start: 660, end: 780, title: '반려견 동반 카페', short: '동반 카페', place: '동네 테라스 카페', doodle: 'coffee', media: shot('dog-cafe') },
      { id: 'dog-park', start: 900, end: 1020, title: '공원', place: '동네 공원', doodle: 'leaf', media: shot('dog-park') },
    ],
  },
];
