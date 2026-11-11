import { resolveMetropolitanAddress } from './ingestion/metropolitan-regions.js';

const EVENT_FIELDS = 'id,title,category,description,publication_status,operation_status,poster_url,start_date,end_date,details,venue_id,updated_at,venues(id,name,address,latitude,longitude,location_status,region_status,sido_code,sido_name,sigungu_code,sigungu_name,city_code,city_name,district_code,district_name),event_sources(id,provider,external_id,source_url,needs_review,source_snapshot,last_applied_snapshot,last_collected_at)';
const STATUSES = new Set(['all', 'draft', 'published', 'archived', 'review']);
const OPERATIONS = new Set(['unknown', 'scheduled', 'changed', 'cancelled', 'completed']);
const date = value => value == null || value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const check = (result, message) => { if (result.error) throw new Error(message); return result.data; };
const trimmed = value => typeof value === 'string' ? value.trim() : '';

export function validateEventEdit(input) {
  const title = trimmed(input.title);
  const start = input.start_date || null;
  const end = input.end_date || null;
  if (!title || title.length > 200) throw new Error('공연명은 1~200자로 입력해주세요.');
  if (!date(start) || !date(end) || (start && end && end < start)) throw new Error('공연 기간을 확인해주세요.');
  if (!OPERATIONS.has(input.operation_status)) throw new Error('공연 상태가 올바르지 않습니다.');
  const details = input.details || {};
  if (typeof details !== 'object' || Array.isArray(details)) throw new Error('상세 정보 형식이 올바르지 않습니다.');
  return {
    title, description: trimmed(input.description) || null,
    start_date: start, end_date: end, operation_status: input.operation_status,
    details: {
      performance_form: ['indoor', 'outdoor', 'street', 'unknown'].includes(details.performance_form) ? details.performance_form : 'unknown',
      genre: trimmed(details.genre) || null, cast: trimmed(details.cast) || null,
      runtime: trimmed(details.runtime) || null, age: trimmed(details.age) || null,
      price: trimmed(details.price) || null, schedule_text: trimmed(details.schedule_text) || null,
    },
  };
}

export function validateVenueEdit(current, input) {
  const name = trimmed(input.name);
  const address = trimmed(input.address).replace(/\s+/g, ' ');
  if (!name || !address) throw new Error('공연장명과 주소를 입력해주세요.');
  const latitude = input.latitude === '' || input.latitude == null ? null : Number(input.latitude);
  const longitude = input.longitude === '' || input.longitude == null ? null : Number(input.longitude);
  if ((latitude == null) !== (longitude == null)
    || latitude != null && (!Number.isFinite(latitude) || !Number.isFinite(longitude)
      || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180)) {
    throw new Error('위도와 경도를 함께 올바르게 입력해주세요.');
  }
  const changedAddress = address !== current.address;
  const changedCoordinates = latitude !== (current.latitude == null ? null : Number(current.latitude))
    || longitude !== (current.longitude == null ? null : Number(current.longitude));
  const patch = { name, address, latitude, longitude };
  if (changedAddress) {
    Object.assign(patch, {
      region_status: 'unverified', location_status: 'unverified',
      sido_code: null, sido_name: null, sigungu_code: null, sigungu_name: null,
      city_code: null, city_name: null, district_code: null, district_name: null,
      district: null, address_source: '관리자 직접 입력',
    });
  }
  if (changedCoordinates) patch.location_status = 'unverified';
  if (input.confirmRegion) {
    const region = resolveMetropolitanAddress(address);
    if (region.status !== 'verified') throw new Error('공식 지역 코드와 주소를 대조할 수 없습니다.');
    Object.assign(patch, region);
    delete patch.status;
    patch.address_source = '관리자 직접 확인';
    patch.region_status = 'verified';
  }
  if (input.confirmLocation) {
    if (!input.locationChecked || latitude == null) throw new Error('지도에서 위치와 좌표를 확인해주세요.');
    if ((patch.region_status ?? current.region_status) !== 'verified') throw new Error('지역 확인을 먼저 완료해주세요.');
    patch.location_status = 'verified';
  }
  return patch;
}

export function createAdminEventsService(client) {
  if (!client) throw new Error('Supabase 연결이 필요합니다.');
  async function access() {
    const { data, error } = await client.auth.getUser();
    if (error || !data?.user) return { user: null, admin: false };
    const role = await client.rpc('is_seoul_event_admin');
    return { user: data.user, admin: !role.error && role.data === true };
  }
  async function requireAdmin() {
    const state = await access();
    if (!state.admin) throw new Error('관리자 권한이 없습니다.');
    return state.user;
  }
  async function requireAudit() {
    const result = await client.from('event_admin_actions').select('id').limit(1);
    if (result.error) throw new Error('게시·검토 기록 SQL을 적용한 뒤 이 작업을 사용할 수 있습니다.');
  }
  return {
    access,
    async listEvents(status = 'all', page = 1) {
      await requireAdmin();
      if (!STATUSES.has(status) || !Number.isInteger(page) || page < 1) throw new Error('목록 조건이 올바르지 않습니다.');
      const sourceJoin = status === 'review' ? 'event_sources!inner' : 'event_sources';
      let query = client.from('events').select(`id,title,publication_status,operation_status,start_date,end_date,updated_at,venue_id,venues(name,address,sigungu_name,location_status,region_status),${sourceJoin}(provider,external_id,needs_review)`, { count: 'exact' });
      if (status === 'review') query = query.eq('event_sources.needs_review', true);
      else if (status !== 'all') query = query.eq('publication_status', status);
      const result = await query.order('updated_at', { ascending: false }).range((page - 1) * 20, page * 20 - 1);
      return { rows: check(result, '공연 목록을 불러오지 못했습니다.') || [], total: result.count || 0 };
    },
    async event(id) {
      await requireAdmin();
      return check(await client.from('events').select(EVENT_FIELDS).eq('id', id).single(), '공연 상세를 불러오지 못했습니다.');
    },
    async saveEvent(id, input) {
      await requireAdmin();
      const patch = validateEventEdit(input);
      const current = check(await client.from('events').select('details').eq('id', id).single(), '기존 공연 정보를 불러오지 못했습니다.');
      patch.details = { ...(current.details || {}), ...patch.details };
      return check(await client.from('events').update(patch).eq('id', id).select(EVENT_FIELDS).single(), '공연 정보를 저장하지 못했습니다.');
    },
    async saveVenue(id, current, input) {
      await requireAdmin();
      const patch = validateVenueEdit(current, input);
      return check(await client.from('venues').update(patch).eq('id', id).select().single(), '공연장 정보를 저장하지 못했습니다.');
    },
    async setPublication(event, publish) {
      await requireAdmin();
      await requireAudit();
      if (publish && (event.venues?.region_status !== 'verified' || event.venues?.location_status !== 'verified'
        || !event.title || !event.start_date || !event.end_date)) {
        throw new Error('공연 정보와 장소·지역·위치를 확인한 뒤 게시할 수 있습니다.');
      }
      const status = publish ? 'published' : 'draft';
      return check(await client.from('events').update({ publication_status: status }).eq('id', event.id)
        .select(EVENT_FIELDS).single(), '게시 상태를 변경하지 못했습니다.');
    },
    async resolveSource(sourceId) {
      await requireAdmin();
      await requireAudit();
      return check(await client.from('event_sources').update({ needs_review: false }).eq('id', sourceId)
        .eq('needs_review', true).select('id').single(), '원본 변경 검토를 완료하지 못했습니다.');
    },
    async runs() {
      await requireAdmin();
      const runs = check(await client.from('ingestion_runs').select('id,provider,status,started_at,finished_at,created_count,updated_count,duplicate_count,unchanged_count,excluded_count,failed_count,error_summary').order('started_at', { ascending: false }).limit(30), '수집 이력을 불러오지 못했습니다.');
      const ids = (runs || []).map(run => run.id);
      if (!ids.length) return { runs: [], items: [] };
      const items = check(await client.from('ingestion_run_items').select('run_id,external_id,disposition,reason_code,created_at').in('run_id', ids).order('created_at', { ascending: false }).limit(100), '수집 오류를 불러오지 못했습니다.');
      return { runs, items: items || [] };
    },
    async actions() {
      await requireAdmin();
      return check(await client.from('event_admin_actions').select('event_ref,action,old_status,new_status,actor_id,actor_role,created_at').order('created_at', { ascending: false }).limit(50), '게시 기록 SQL이 아직 적용되지 않았습니다.');
    },
  };
}
