import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSeoulEvent } from '../lib/seoul-event-mapping.js';

const indoor = {
  verified: true, kind: 'indoor', name: '서울 공연장',
  address: '서울특별시 마포구 양화로 1', district: '마포구',
};
const show = {
  id: 'PF123456', source: 'kopis', kind: 'performance', title: '공연',
  area: '서울특별시', startDate: '2026.11.09', endDate: '2026.11.30', status: '공연중',
};

test('KOPIS 공연은 검증된 서울 장소에서만 초안으로 매핑하고 임의 회차를 만들지 않는다', () => {
  const result = mapSeoulEvent(show, { venueEvidence: indoor, collectedAt: '2026-11-09T00:00:00Z' });
  assert.equal(result.accepted, true);
  assert.equal(result.event.category, 'indoor_performance');
  assert.equal(result.event.publication_status, 'draft');
  assert.equal(result.event.start_date, '2026-11-09');
  assert.deepEqual(result.occurrences, []);
  assert.deepEqual([result.source.provider, result.source.external_id], ['kopis', 'PF123456']);
});

test('주소 증거가 없거나 서울 밖인 행사는 거절한다', () => {
  assert.equal(mapSeoulEvent(show, {}).reason, 'unverified_seoul_venue');
  assert.equal(mapSeoulEvent({ ...show, area: '부산광역시' }, { venueEvidence: indoor }).reason, 'outside_seoul');
});

test('날짜가 없으면 날짜와 회차를 만들지 않는다', () => {
  const result = mapSeoulEvent({ ...show, startDate: '', endDate: '' }, { venueEvidence: indoor });
  assert.equal(result.event.start_date, null);
  assert.equal(result.event.end_date, null);
  assert.deepEqual(result.occurrences, []);
});

test('현재 문화정보 전시 데이터는 네 카테고리 밖이라 저장 대상으로 분류하지 않는다', () => {
  const result = mapSeoulEvent({
    id: 'culture:42', source: 'culture', kind: 'exhibition', title: '전시', area: '서울', genre: '전시',
  }, { venueEvidence: indoor });
  assert.equal(result.reason, 'category_out_of_scope');
});

test('문화정보 축제형 데이터는 별도 공급 경로가 생기면 매핑할 수 있다', () => {
  const result = mapSeoulEvent({
    id: 'culture:42', source: 'culture', kind: 'event', title: '축제', area: '서울', genre: '축제',
  }, { venueEvidence: indoor });
  assert.equal(result.accepted, true);
  assert.equal(result.event.category, 'festival');
  assert.equal(result.source.external_id, '42');
});
