import { createPublicEventsService, parseEventFilters } from './public-events.js';
import { listShows } from './kopis.js';
import { listExhibitions } from './culture.js';
import { seoulCultureVenue } from './culture-venues.js';
import { neighborhoods } from './sailro-flags.js';
import { coursesByEvent, seoulToday, summaryText } from './curated-courses.js';

// 홈 '이번 주말 서울 행사': 오늘부터 이번 일요일까지 서울 행사.
// 출처: 관리자가 게시한 DB 행사 + KOPIS 공연(서울) + 문화포털 전시(서울). 한 출처가 실패해도 나머지를 보여준다.
export function weekRange(today = seoulToday()) {
  const date = new Date(today + 'T00:00:00Z');
  const toSunday = (7 - date.getUTCDay()) % 7;
  const end = new Date(date.getTime() + toSunday * 86400000).toISOString().slice(0, 10);
  return { from: today, to: end };
}
const dash = value => value ? String(value).replaceAll('.', '-') : value;
const overlaps = (item, { from, to }) => item.startDate && item.endDate && item.startDate <= to && item.endDate >= from;

export function neighborhoodOf(...texts) {
  const haystack = texts.filter(Boolean).join(' ');
  return neighborhoods().find(hood => hood.keywords.some(keyword => haystack.includes(keyword)))?.id || null;
}
// 가격 문구로 무료/유료만 가린다. 문구가 없으면 null(화면에는 '요금 확인').
export function priceKind(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  const hasAmount = /[1-9][\d,]*\s*원/.test(value);
  return /무료/.test(value) && !hasAmount ? 'free' : 'paid';
}
const short = (text, max = 40) => !text ? null : String(text).length <= max ? String(text) : String(text).slice(0, max - 1) + '…';

// 외부 API 제목에 섞여 오는 HTML 엔티티(&middot; 등)를 글자로 바꾼다. 화면에서는 다시 이스케이프된다.
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·', nbsp: ' ', hellip: '…',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', bull: '•' };
export const decodeEntities = text => String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
  if (code[0] !== '#') return Object.hasOwn(entities, code.toLowerCase()) ? entities[code.toLowerCase()] : match;
  const hex = code[1].toLowerCase() === 'x';
  const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
  return point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff) ? String.fromCodePoint(point) : match;
});

function normalize(item, source) {
  const id = item.id.includes(':') ? item.id : `${source}:${item.id}`;
  return {
    id, source, title: decodeEntities(item.title), startDate: dash(item.startDate), endDate: dash(item.endDate),
    time: short(decodeEntities(item.schedule)), venue: decodeEntities(item.venue), address: decodeEntities(item.address),
    category: item.category || item.genre || (source === 'culture' ? '전시' : '공연'),
    price: priceKind(item.price), image: item.posterUrl || null,
    href: id.startsWith('db:') ? '/events/' + id.slice(3) : null,
    hood: neighborhoodOf(item.venue, item.address, item.title),
    // 포스터·정보 출처 표시(공공누리 출처 표시 조건). DB 행사는 수집 출처 이름을 쓴다.
    credit: source === 'kopis' ? 'KOPIS' : source === 'culture' ? '문화포털' : item.sourceName || null,
  };
}

let publicEvents;
const defaultSources = {
  async database(range) {
    publicEvents ||= createPublicEventsService({ url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY, serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY });
    const { events } = await publicEvents.list(parseEventFilters({ region: 'seoul', from: range.from, to: range.to, pageSize: 100 }));
    return events;
  },
  async kopis(range) { return (await listShows({ ...range, rows: 100, signgucode: 11 })).shows.filter(show => !show.area || show.area.includes('서울')); },
  async culture(range) { return (await listExhibitions({ ...range, rows: 100 })).exhibitions.flatMap(item => seoulCultureVenue(item) || []); },
};
const order = { database: 0, culture: 1, kopis: 2 };

export async function weekendEvents({ today = seoulToday(), sources = defaultSources } = {}) {
  const range = weekRange(today);
  const results = await Promise.allSettled(Object.entries(sources).map(async ([name, load]) => (await load(range)).map(item => normalize(item, name === 'database' ? 'db' : name))));
  const failed = Object.keys(sources).filter((_, index) => results[index].status === 'rejected');
  for (const [index, result] of results.entries()) if (result.status === 'rejected') console.error(`[sailro weekend] ${Object.keys(sources)[index]} 실패:`, result.reason?.message || result.reason);
  const byId = new Map();
  for (const item of results.flatMap(result => result.status === 'fulfilled' ? result.value : [])) if (overlaps(item, range) && !byId.has(item.id)) byId.set(item.id, item);
  // 운영 코스가 묶인 행사는 외부 목록에서 빠져도(페이지 밖 등) 코스의 행사 정보로 보여준다.
  const linked = coursesByEvent(today);
  for (const [eventId, courses] of linked) {
    const info = courses[0].event;
    if (byId.has(eventId) || !info || !overlaps(info, range)) continue;
    byId.set(eventId, { id: eventId, source: eventId.split(':')[0], title: info.title, startDate: info.startDate, endDate: info.endDate, time: null,
      venue: info.venue || '', address: '', category: '행사', price: null, image: courses[0].image || courses[0].stops[0].photo, credit: null,
      href: eventId.startsWith('db:') ? '/events/' + eventId.slice(3) : null, hood: courses[0].neighborhood });
  }
  const events = [...byId.values()].map(item => {
    const courses = (linked.get(item.id) || []).map(course => ({ slug: course.slug, title: course.title, summary: summaryText(course) }));
    return { ...item, hood: item.hood || (courses.length ? linked.get(item.id)[0].neighborhood : null), courseCount: courses.length, courses };
  }).sort((a, b) => b.courseCount - a.courseCount || (order[a.source === 'db' ? 'database' : a.source] ?? 3) - (order[b.source === 'db' ? 'database' : b.source] ?? 3)
    || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title, 'ko'));
  return { range, neighborhoods: neighborhoods().map(({ id, label }) => ({ id, label })), events, partial: failed.length > 0 };
}
