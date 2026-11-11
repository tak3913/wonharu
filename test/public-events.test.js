import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicEventsService, mapPublicEvent, parseEventFilters } from '../lib/public-events.js';

const venue = { id: '22222222-2222-2222-2222-222222222222', name: '공연장', address: '경기도 수원시 영통구 광교로 1',
  sido_code: '4100000000', sido_name: '경기도', sigungu_code: '4111700000', sigungu_name: '수원시 영통구',
  city_code: '4111000000', city_name: '수원시', district_code: '4111700000', district_name: '영통구',
  location_status: 'verified', region_status: 'verified' };
const row = { id: '11111111-1111-1111-1111-111111111111', title: '수원 공연', category: 'performance',
  description: '공식 공연', publication_status: 'published', operation_status: 'scheduled', poster_url: null,
  start_date: '2026-11-10', end_date: '2026-11-12', details: { genre: '연극', performance_form: 'unknown' }, venues: venue };

test('공개 행사는 검증된 장소와 published 상태만 매핑하고 출처 원문을 숨긴다', () => {
  assert.equal(mapPublicEvent({ ...row, publication_status: 'draft' }), null);
  assert.equal(mapPublicEvent({ ...row, venues: { ...venue, location_status: 'unverified' } }), null);
  assert.equal(mapPublicEvent({ ...row, venues: { ...venue, sido_code: '2600000000' } }), null);
  const result = mapPublicEvent(row, 'kopis:PF305934');
  assert.equal(result.id, `db:${row.id}`);
  assert.equal(result.canonicalId, 'kopis:PF305934');
  assert.equal(result.cityCode, '4111000000');
  assert.equal(result.districtCode, '4111700000');
  assert.equal(result.dateBasis, 'period');
  assert.equal(result.genre, '연극');
  assert.equal('source_snapshot' in result, false);
  assert.equal('source_url' in result, false);
});

test('월·날짜·지역·장르·검색·페이지 조합을 검증한다', () => {
  assert.deepEqual(parseEventFilters({ month: '2026-11', region: 'gyeonggi', cityCode: '4111000000',
    districtCode: '4111700000', genre: '연극', q: '수원 공연', page: '2', pageSize: '12' }), {
    month: '2026-11', date: null, from: null, to: null, category: null, upcoming: false, region: 'gyeonggi', cityCode: '4111000000', districtCode: '4111700000',
    genre: '연극', keyword: '수원 공연', page: 2, pageSize: 12, sort: 'start_asc',
  });
  assert.equal(parseEventFilters({ date: '2026-11-10' }).date, '2026-11-10');
  assert.throws(() => parseEventFilters({ date: '2026-11-31' }), /날짜/);
  assert.throws(() => parseEventFilters({ region: 'all', districtCode: '4111700000' }), /상위 지역/);
  assert.throws(() => parseEventFilters({ q: 'x),publication_status.eq.draft' }), /검색어/);
});

function fakeClient(rows, recorder) {
  const chain = {
    select(...args) { recorder.push(['select', ...args]); return this; },
    eq(...args) { recorder.push(['eq', ...args]); return this; },
    in(...args) { recorder.push(['in', ...args]); return this; },
    lte(...args) { recorder.push(['lte', ...args]); return this; },
    gte(...args) { recorder.push(['gte', ...args]); return this; },
    ilike(...args) { recorder.push(['ilike', ...args]); return this; },
    or(...args) { recorder.push(['or', ...args]); return this; },
    order(...args) { recorder.push(['order', ...args]); return this; },
    range(...args) { recorder.push(['range', ...args]); return this; },
    limit(...args) { recorder.push(['limit', ...args]); return this; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(resolve) { resolve({ data: rows, error: null, count: rows.length }); },
  };
  return { from(table) { recorder.push(['from', table]); return chain; } };
}

test('공개 조회는 DB 조건을 강제하고 공개한 ID에 대해서만 중복 키를 읽는다', async () => {
  const calls = [];
  const sourceCalls = [];
  const client = fakeClient([row], calls);
  const source = fakeClient([{ event_id: row.id, provider: 'kopis', external_id: 'PF305934', source_snapshot: { secret: true } }], sourceCalls);
  const service = createPublicEventsService({ publicClient: client, sourceClient: source });
  const result = await service.list(parseEventFilters({ month: '2026-11', region: 'gyeonggi',
    cityCode: '4111000000', districtCode: '4111700000', genre: '연극', page: 1 }));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].canonicalId, 'kopis:PF305934');
  assert.equal(JSON.stringify(result).includes('secret'), false);
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'publication_status' && call[2] === 'published'));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'venues.location_status' && call[2] === 'verified'));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'venues.city_code' && call[2] === '4111000000'));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'venues.district_code' && call[2] === '4111700000'));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'details->>genre' && call[2] === '연극'));
  assert.ok(sourceCalls.some(call => call[0] === 'in' && call[1] === 'event_id' && call[2][0] === row.id));
  const detail = await service.detail(row.id);
  assert.equal(detail.id, `db:${row.id}`);
});

test('KOPIS 장르명의 괄호와 슬래시는 허용하고 PostgREST 구문 문자는 거절한다', () => {
  assert.equal(parseEventFilters({ genre: '무용(서양/한국무용)' }).genre, '무용(서양/한국무용)');
  assert.equal(parseEventFilters({ genre: '서양음악(클래식)' }).genre, '서양음악(클래식)');
  assert.throws(() => parseEventFilters({ genre: '연극,publication_status.eq.draft' }), /장르/);
});

test('기간 필터는 최대 31일 범위를 검증하고 기간과 겹치는 게시 행사를 조회한다', async () => {
  const filters = parseEventFilters({ from: '2026-11-14', to: '2026-11-15' });
  assert.deepEqual([filters.from, filters.to], ['2026-11-14', '2026-11-15']);
  assert.throws(() => parseEventFilters({ from: '2026-11-15', to: '2026-11-14' }), /종료일/);
  assert.throws(() => parseEventFilters({ from: '2026-11-01', to: '2026-12-02' }), /31일/);
  assert.throws(() => parseEventFilters({ from: '2026-11-01' }), /기간/);
  const calls = [];
  await createPublicEventsService({ publicClient: fakeClient([], calls) }).list(filters);
  assert.ok(calls.some(call => call[0] === 'lte' && call[1] === 'start_date' && call[2] === '2026-11-15'));
  assert.ok(calls.some(call => call[0] === 'gte' && call[1] === 'end_date' && call[2] === '2026-11-14'));
});

test('카테고리 필터는 공개 카테고리만 허용하고 DB 조회에 반영한다', async () => {
  assert.equal(parseEventFilters({ category: 'flea_market' }).category, 'flea_market');
  assert.equal(parseEventFilters({}).category, null);
  assert.throws(() => parseEventFilters({ category: 'unclassified' }), /카테고리/);
  assert.throws(() => parseEventFilters({ category: 'x),publication_status.eq.draft' }), /카테고리/);
  const calls = [];
  await createPublicEventsService({ publicClient: fakeClient([], calls) }).list(parseEventFilters({ category: 'festival' }));
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'category' && call[2] === 'festival'));
});
