import { createClient } from '@supabase/supabase-js';
import { resolveRange } from './date-range.js';

const FIELDS = 'id,title,category,description,publication_status,operation_status,poster_url,start_date,end_date,details,updated_at,venues!inner(id,name,address,latitude,longitude,sido_code,sido_name,sigungu_code,sigungu_name,city_code,city_name,district_code,district_name,location_status,region_status)';
export const PUBLIC_CATEGORIES = ['festival', 'flea_market', 'street_performance', 'indoor_performance', 'performance'];
const PROVINCES = { seoul: '1100000000', gyeonggi: '4100000000', incheon: '2800000000' };
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const month = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '');
const safeLink = value => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null; } catch { return null; } };
const labelDate = value => value?.replaceAll('-', '.') || null;

export function parseEventFilters(query = {}) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? 24);
  if (!Number.isInteger(page) || page < 1 || page > 1000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error('페이지 범위가 올바르지 않습니다.');
  if (query.month && !month(String(query.month))) throw new Error('월 형식이 올바르지 않습니다.');
  if (query.date && !date(String(query.date))) throw new Error('날짜 형식이 올바르지 않습니다.');
  const region = String(query.region || 'all');
  if (!['all', ...Object.keys(PROVINCES)].includes(region)) throw new Error('지역 값이 올바르지 않습니다.');
  const keyword = String(query.q || '').trim();
  if (keyword.length > 80 || (keyword && !/^[\p{L}\p{N}\s-]+$/u.test(keyword))) throw new Error('검색어에 사용할 수 없는 문자가 있습니다.');
  const genre = String(query.genre || '').trim();
  if (genre.length > 60 || (genre && !/^[\p{L}\p{N}\s()/-]+$/u.test(genre))) throw new Error('장르 값이 올바르지 않습니다.');
  const code = value => value == null || value === '' ? null : /^\d{10}$/.test(String(value)) ? String(value) : (() => { throw new Error('지역 코드가 올바르지 않습니다.'); })();
  const cityCode = code(query.cityCode);
  const districtCode = code(query.districtCode);
  if (region === 'all' && (cityCode || districtCode)) throw new Error('상위 지역을 먼저 선택해주세요.');
  const category = query.category ? String(query.category) : null;
  if (category && !PUBLIC_CATEGORIES.includes(category)) throw new Error('카테고리 값이 올바르지 않습니다.');
  const sort = String(query.sort || 'start_asc');
  if (!['start_asc', 'start_desc', 'updated_desc'].includes(sort)) throw new Error('정렬 값이 올바르지 않습니다.');
  let from = null, to = null;
  if (query.from || query.to) ({ from, to } = resolveRange({ from: String(query.from || ''), to: String(query.to || '') }));
  const upcoming = ['1', 'true'].includes(String(query.upcoming || ''));
  return { page, pageSize, month: query.month ? String(query.month) : null, date: query.date ? String(query.date) : null, from, to, category, upcoming, region, cityCode, districtCode, keyword, genre, sort };
}

function visible(row) {
  const venue = row.venues;
  return row.publication_status === 'published' && venue?.location_status === 'verified'
    && venue?.region_status === 'verified' && Object.values(PROVINCES).includes(venue.sido_code);
}

export function mapPublicEvent(row, canonicalId = null) {
  if (!visible(row)) return null;
  const venue = row.venues;
  return {
    id: `db:${row.id}`, canonicalId, source: 'database',
    kind: ['performance', 'indoor_performance', 'street_performance'].includes(row.category) ? 'performance' : 'event',
    category: row.category, title: row.title, synopsis: row.description,
    startDate: labelDate(row.start_date), endDate: labelDate(row.end_date), dateBasis: 'period',
    status: row.operation_status, posterUrl: row.poster_url,
    area: venue.sigungu_name || venue.sido_name, venue: venue.name, address: venue.address,
    latitude: venue.latitude ?? null, longitude: venue.longitude ?? null,
    regionCode: venue.sido_code, cityCode: venue.city_code, districtCode: venue.district_code || venue.sigungu_code,
    genre: row.details?.genre || null, cast: row.details?.cast || null,
    schedule: row.details?.schedule_text || null, closure: row.details?.closure_text || null,
    closedWeekdays: row.details?.closed_weekdays, openWeekdays: row.details?.open_weekdays, closedDates: row.details?.closed_dates, runtime: row.details?.runtime || null,
    age: row.details?.age || null, price: row.details?.price || null,
    station: row.details?.nearest_station, parking: row.details?.parking, studentDiscount: row.details?.student_discount,
    performanceForm: row.details?.performance_form || 'unknown',
    regionName: venue.sido_name || null, updatedAt: row.updated_at || null,
    sourceName: row.details?.source_name || null,
    ticketLinks: safeLink(row.details?.official_url) ? [{ name: '공식 정보', url: safeLink(row.details.official_url) }] : [],
  };
}

export function createPublicEventsService({ url, anonKey, serviceRoleKey, publicClient, sourceClient } = {}) {
  if (!publicClient && (!url || !anonKey)) throw new Error('Supabase 공개 조회 설정이 필요합니다.');
  const client = publicClient || createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const sources = sourceClient || (serviceRoleKey ? createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null);
  async function canonicalIds(ids) {
    if (!sources || !ids.length) return new Map();
    const { data, error } = await sources.from('event_sources').select('event_id,provider,external_id').in('event_id', ids).eq('provider', 'kopis');
    if (error) return new Map();
    return new Map(data.map(item => [item.event_id, `kopis:${item.external_id}`]));
  }
  function baseQuery() {
    return client.from('events').select(FIELDS, { count: 'exact' })
      .eq('publication_status', 'published')
      .eq('venues.location_status', 'verified')
      .eq('venues.region_status', 'verified')
      .in('venues.sido_code', Object.values(PROVINCES));
  }
  return {
    async list(filters) {
      let request = baseQuery();
      if (filters.month) {
        const last = new Date(Number(filters.month.slice(0, 4)), Number(filters.month.slice(5)), 0).getDate();
        request = request.lte('start_date', `${filters.month}-${String(last).padStart(2, '0')}`).gte('end_date', `${filters.month}-01`);
      }
      if (filters.date) request = request.lte('start_date', filters.date).gte('end_date', filters.date);
      if (filters.from) request = request.lte('start_date', filters.to).gte('end_date', filters.from);
      if (filters.region !== 'all') request = request.eq('venues.sido_code', PROVINCES[filters.region]);
      if (filters.cityCode) request = request.eq('venues.city_code', filters.cityCode);
      if (filters.districtCode) request = request.eq('venues.district_code', filters.districtCode);
      if (filters.keyword) {
        const { data: venues, error: venueError } = await client.from('venues').select('id')
          .eq('location_status', 'verified').eq('region_status', 'verified')
          .ilike('name', `%${filters.keyword}%`).limit(500);
        if (venueError) throw new Error('장소 검색에 실패했습니다.');
        const byVenue = (venues || []).map(venue => venue.id);
        const terms = [`title.ilike.%${filters.keyword}%`, `description.ilike.%${filters.keyword}%`];
        if (byVenue.length) terms.push(`venue_id.in.(${byVenue.join(',')})`);
        request = request.or(terms.join(','));
      }
      if (filters.genre) request = request.eq('details->>genre', filters.genre);
      if (filters.category) request = request.eq('category', filters.category);
      // 진행 중·예정 행사만(종료일이 오늘 이후). 날짜는 서울 기준.
      if (filters.upcoming) request = request.gte('end_date', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()));
      const descending = filters.sort !== 'start_asc';
      request = request.order(filters.sort === 'updated_desc' ? 'updated_at' : 'start_date', { ascending: !descending, nullsFirst: false })
        .order('id', { ascending: true }).range((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize - 1);
      const { data, error, count } = await request;
      if (error) throw new Error('공개 행사 조회에 실패했습니다.');
      const rows = (data || []).filter(visible);
      const origins = await canonicalIds(rows.map(row => row.id));
      return { events: rows.map(row => mapPublicEvent(row, origins.get(row.id) || null)),
        page: filters.page, pageSize: filters.pageSize, total: count || 0, hasMore: filters.page * filters.pageSize < (count || 0) };
    },
    // Published + verified-venue rows only, for server-rendered pages and the sitemap.
    // DAYLOG public courses and journals for the sitemap. Test accounts are already excluded by the RPCs.
    async listDaylog() {
      const courses = [], journals = [];
      for (let offset = 0; offset < 50000; offset += 500) {
        const { data, error } = await client.rpc('daylog_public_courses').range(offset, offset + 499);
        if (error) throw new Error('DAYLOG 코스 사이트맵을 만들지 못했습니다.');
        courses.push(...data.map(item => ({ slug: item.slug, publishedAt: item.publishedAt })));
        if (data.length < 500) break;
      }
      for (let offset = 0; offset < 5000; offset += 12) {
        const { data, error } = await client.rpc('daylog_community_feed', { p_mode: 'latest', p_region: null, p_theme: null, p_offset: offset });
        if (error) throw new Error('DAYLOG 항해일지 사이트맵을 만들지 못했습니다.');
        journals.push(...data.slice(0, 12).map(item => ({ id: item.id, publishedAt: item.publishedAt })));
        if (data.length <= 12) break;
      }
      return { courses, journals };
    },
    async listPublished({ endFrom = null, limit = 1000, offset = 0 } = {}) {
      let request = baseQuery();
      if (endFrom) request = request.gte('end_date', endFrom);
      const { data, error, count } = await request.order('start_date', { ascending: true, nullsFirst: false })
        .order('id', { ascending: true }).range(offset, offset + limit - 1);
      if (error) throw new Error('공개 행사 조회에 실패했습니다.');
      return { events: (data || []).filter(visible).map(row => mapPublicEvent(row)), total: count || 0 };
    },
    async detail(id) {
      const { data, error } = await baseQuery().eq('id', id).maybeSingle();
      if (error) throw new Error('공개 행사 상세 조회에 실패했습니다.');
      if (!data || !visible(data)) return null;
      const origins = await canonicalIds([id]);
      return mapPublicEvent(data, origins.get(id) || null);
    },
  };
}
