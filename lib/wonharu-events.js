import { getExhibition, listExhibitions } from './culture.js';
import { correctedOutsideSeoul, seoulCultureVenue } from './culture-venues.js';
import { compareUpcomingEvents, eventRangeStatus, weekdayLabels } from '../public/js/wonharu/event-days.js';
import { seoulToday } from './curated-courses.js';
import { getShow, listShows } from './kopis.js';
import { createPublicEventsService, parseEventFilters } from './public-events.js';
import { neighborhoods } from './sailro-flags.js';
import { decodeEntities, weekRange } from './sailro-weekend.js';
import { hasLocation, validDate } from '../public/js/wonharu/model.js';
import { weekendRange } from '../public/js/calendar-grid.js';
import { validId } from './wonharu.js';
import { officialEvents } from './wonharu-official-events.js';

const categories = {
  exhibition: '전시', performance: '공연', festival: '축제', flea_market: '플리마켓',
  street_performance: '거리 공연', indoor_performance: '실내 공연',
};
const seoul = value => /^서울(?:특별시)?(?:\s|$)/.test(value?.trim());
const dateKey = value => value?.replaceAll('.', '-');
const label = value => decodeEntities(value).trim();
const safeLink = value => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
};

function publicEvents() {
  return createPublicEventsService({
    url: process.env.SUPABASE_URL,
    anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
}

async function exhibitions(range) {
  const rows = 100;
  const first = await listExhibitions({ ...range, rows, sido: '서울' });
  const items = [...first.exhibitions];
  let more = first.hasMore;
  // Some feeds ignore the region parameter. Keep validating the actual venue on each page.
  for (let page = 2; more && page <= 5; page++) {
    const next = await listExhibitions({ ...range, rows, page, sido: '서울' }).catch(() => null);
    if (!next) break;
    items.push(...next.exhibitions);
    more = next.hasMore;
  }
  return { items: items.flatMap(item => seoulCultureVenue(item) || []), more };
}

const sources = {
  official: {
    async list() { return { items: officialEvents, more: false }; },
    async detail(id) { return officialEvents.find(event => event.id === id); },
    id: /^[a-z0-9-]{1,64}$/,
  },
  culture: { list: exhibitions, detail: getExhibition, id: /^\d{1,20}$/, credit: '문화포털' },
  kopis: {
    async list(range) {
      const { shows, hasMore } = await listShows({ ...range, rows: 100, signgucode: 11 });
      return { items: shows.filter(show => !show.area || seoul(show.area)), more: hasMore };
    },
    detail: getShow, id: /^PF\d{1,20}$/, credit: 'KOPIS',
  },
  db: {
    async list(range) {
      const { events, total } = await publicEvents().list(parseEventFilters({ ...range, region: 'seoul', pageSize: 100 }));
      return { items: events, more: total > 100 };
    },
    detail: id => publicEvents().detail(id),
  },
};

const winterFestival = 'https://winterfestival.co.kr/program-festivals';
const verifiedEvents = {
  'a31e3ecd-73db-4d33-a6cd-0b7b05377d95': {
    schedule: '일~목 17:30–22:00 · 금~토 17:30–22:30',
    openWeekdays: [0, 1, 2, 3, 4, 5, 6], station: '광화문역', editorialPriority: true, venueSource: winterFestival,
  },
  'f6d5b385-b95f-4dc7-b477-53fd1e668d06': {
    schedule: '매일 18:00–23:00', openWeekdays: [0, 1, 2, 3, 4, 5, 6],
    station: '광화문역(청계광장 쪽)', editorialPriority: true, venueSource: winterFestival,
  },
};
const validWeekdays = value => Array.isArray(value) ? [...new Set(value.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))] : [];
const closedFromText = value => {
  const text = label(value);
  if (/^(?:매주\s*)?(?:[일월화수목금토](?:요일)?|공휴일)(?:\s*[,·/및과와]\s*(?:[일월화수목금토](?:요일)?|공휴일))*\s*(?:휴관|휴무)?$/.test(text)) {
    return [...text.replace(/공휴일|요일|휴관|휴무|매주/g, '')].map(char => weekdayLabels.indexOf(char)).filter(day => day >= 0);
  }
  return [];
};

export function normalizeEvent(item, source) {
  const id = item.id.split(':').at(-1);
  const startDate = dateKey(item.startDate), endDate = dateKey(item.endDate);
  const category = source === 'culture' ? 'exhibition' : item.category || 'performance';
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate || !Object.hasOwn(categories, category)) return null;
  const confirmed = source === 'db' ? verifiedEvents[id] : null;
  const title = label(item.title);
  if (!title) return null;
  return {
    id, source, title, place: label(item.venue), address: label(item.address), area: label(item.area),
    startDate, endDate, category, image: safeLink(item.posterUrl),
    synopsis: label(item.synopsis), schedule: label(item.schedule), price: label(item.price), closure: label(item.closure),
    organizer: label(item.organizer), organizerAddress: label(item.organizerAddress),
    closedWeekdays: [...new Set([...validWeekdays(item.closedWeekdays), ...closedFromText(item.closure)])],
    openWeekdays: validWeekdays(item.openWeekdays),
    closedDates: Array.isArray(item.closedDates) ? item.closedDates.filter(validDate) : [],
    openDates: Array.isArray(item.openDates) ? item.openDates.filter(validDate) : [],
    editorialPriority: item.editorialPriority === true,
    runtime: label(item.runtime), station: label(item.station), parking: label(item.parking),
    studentDiscount: label(item.studentDiscount), venueSource: safeLink(item.venueSource),
    ...confirmed,
    ...(hasLocation(item) ? { latitude: item.latitude, longitude: item.longitude } : {}),
    links: (item.ticketLinks || []).flatMap(link => {
      const url = safeLink(link.url);
      return url ? [{ url, name: label(link.name) || '안내 보기' }] : [];
    }),
    credit: sources[source].credit || item.sourceName || null,
  };
}

export const validEvent = (source, id) => Object.hasOwn(sources, source) && (source === 'db' ? validId(id) : sources[source].id.test(id));

export async function seoulEvents(date, weekend = false) {
  const today = seoulToday();
  const range = date ? { from: date, to: date } : weekend ? weekendRange(today) : weekRange(today);
  const results = await Promise.allSettled(Object.entries(sources).map(async ([source, provider]) => {
    const { items, more } = await provider.list(range);
    return {
      events: items.map(item => normalizeEvent(item, source)).filter(item => item && item.startDate <= range.to && item.endDate >= range.from),
      represented: new Set(items.map(item => item.canonicalId).filter(Boolean)),
      more,
    };
  }));
  if (results.slice(1).every(result => result.status === 'rejected') && !results[0].value?.events.length) throw new Error('서울 행사 정보를 가져오지 못했습니다.');
  const available = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  const represented = new Set(available.flatMap(result => [...result.represented]));
  const distinct = new Map();
  const identity = event => event.title.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '') + ':' + event.startDate;
  const controlled = new Set(available.flatMap(result => result.events.filter(event => event.source === 'official').map(identity)));
  for (const event of available.flatMap(result => result.events)) {
    if (event.source !== 'official' && controlled.has(identity(event))) continue;
    const key = event.source + ':' + event.id;
    if (!distinct.has(key) && !(event.source === 'kopis' && represented.has(key))) distinct.set(key, event);
  }
  const events = [...distinct.values()].flatMap(event => {
    const operatingStatus = eventRangeStatus(event, range);
    return operatingStatus === 'closed' ? [] : [{ ...event, operatingStatus }];
  }).sort(compareUpcomingEvents);
  return {
    events, categories: Object.entries(categories), range, neighborhoods: neighborhoods(),
    partial: available.length < results.length || available.some(result => result.more),
  };
}

export async function seoulEvent(source, id, visitDate) {
  if (!validEvent(source, id)) return null;
  const provider = sources[source];
  if (source === 'culture' && correctedOutsideSeoul(id)) return null;
  let detail = await provider.detail(id);
  if (!detail) return null;
  if (source === 'culture') {
    detail = seoulCultureVenue(detail);
    if (!detail) return null;
  } else if (source === 'official') {
    if (!seoul(detail.address)) return null;
  } else if (source === 'db') {
    if (detail.regionCode !== '1100000000') return null;
  } else if (detail.area && !seoul(detail.area) || detail.address && !seoul(detail.address)) {
    return null;
  } else if (!seoul(detail.area) && !seoul(detail.address)) {
    // Some upstream detail records omit the area. Confirm against the Seoul-scoped list.
    const date = visitDate || dateKey(detail.startDate);
    if (!validDate(date)) return null;
    const { items } = await provider.list({ from: date, to: date });
    if (!items.some(item => item.id.split(':').at(-1) === id)) return null;
  }
  const normalized = normalizeEvent(detail, source);
  return normalized?.id === id ? normalized : null;
}
