import test from 'node:test';
import assert from 'node:assert/strict';
import { createTourSource } from '../lib/ingestion/tour-source.js';
import { classifyTourEvent, mapTourEvent } from '../lib/ingestion/tour-mapping.js';
import { previewTourEvents } from '../lib/ingestion/tour-runner.js';

// 2026-11-11 실제 응답(.runtime/source-probe.json) 형식을 따른 표본
const market = { addr1: '인천광역시 제물포구 월미로 33 (북성동1가)', addr2: '', contentid: '3522322', contenttypeid: '15',
  eventstartdate: '20261204', eventenddate: '20261220', firstimage: 'http://tong.visitkorea.or.kr/cms/a.jpg', cpyrhtDivCd: 'Type3',
  mapx: '126.6144291728', mapy: '37.4740', title: '오슬로우 빈티지 크리스마스 마켓', lDongRegnCd: '28', lDongSignguCd: '125',
  lclsSystm1: 'EV', lclsSystm2: 'EV03', lclsSystm3: 'EV030400', modifiedtime: '20261101120000', tel: '032-000-0000' };
const fireworks = { ...market, contentid: '100', title: '운정호수공원 불꽃축제', addr1: '경기도 파주시 소리천로 67 (와동동)', lDongRegnCd: '41',
  eventstartdate: '20261031', eventenddate: '20261231', lclsSystm2: 'EV01', lclsSystm3: 'EV010200' };
const concert = { ...market, contentid: '200', title: '국악공연 진연', addr1: '서울특별시 종로구 인사동5길 10 (인사동)', lDongRegnCd: '11', lclsSystm2: 'EV02', lclsSystm3: 'EV020100' };

test('TourAPI 분류는 축제(EV01)만 자동 지정하고 마켓은 행사명으로 추천만 한다', () => {
  assert.equal(classifyTourEvent(fireworks).category, 'festival');
  assert.equal(classifyTourEvent(market).category, null);
  assert.equal(classifyTourEvent(market).suggested, 'flea_market');
  assert.equal(classifyTourEvent({ ...market, title: '한강역사탐방' }).suggested, null, 'EV030400이어도 마켓이 아니면 추천하지 않는다');
  assert.equal(classifyTourEvent({ ...market, title: '컬처라운지 경기, 장(場)' }).suggested, 'flea_market');
  assert.deepEqual([classifyTourEvent({ ...concert, title: '2026 남산 나이트 페스티벌', lclsSystm3: 'EV030400' }).category, classifyTourEvent({ ...concert, title: '2026 남산 나이트 페스티벌', lclsSystm3: 'EV030400' }).suggested], [null, 'festival']);
  assert.equal(classifyTourEvent(concert).category, null);
  assert.equal(classifyTourEvent({ lclsSystm3: 'EV030100' }).category, null);
});

test('TourAPI 행사는 초안·미검증 장소 후보로만 변환하고 확인되지 않은 값은 비워둔다', () => {
  const intro = { eventplace: '월미 문화의거리', playtime: '12:00~20:00', usetimefestival: '무료', eventhomepage: '<a href="https://example.org/market" target="_blank">공식</a>' };
  const common = { overview: '월미도에서 열리는 빈티지 크리스마스 마켓입니다.<br>셀러 50팀이 참여합니다.' };
  const result = mapTourEvent(market, { common, intro, today: '2026-11-11' });
  assert.equal(result.disposition, 'needs_review');
  assert.equal(result.reason, '카테고리 미정');
  assert.equal(result.suggestedCategory, 'flea_market');
  assert.equal('publication_status' in result.event, false, '게시 상태는 저장 함수가 draft로 강제한다');
  assert.equal(result.event.category, 'unclassified');
  assert.equal(mapTourEvent(fireworks, { common, intro, today: '2026-11-11' }).disposition, 'ready');
  assert.equal(result.event.start_date, '2026-12-04');
  assert.equal(result.event.poster_url, 'https://tong.visitkorea.or.kr/cms/a.jpg');
  assert.equal(result.event.description, '월미도에서 열리는 빈티지 크리스마스 마켓입니다.\n셀러 50팀이 참여합니다.');
  assert.equal(result.event.details.official_url, 'https://example.org/market');
  assert.equal(result.event.details.schedule_text, '12:00~20:00');
  assert.equal(result.venue.name, '월미 문화의거리');
  assert.equal('location_status' in result.venue, false, '위치 검증 상태는 저장 함수가 미검증으로 강제한다');
  assert.equal(result.venue.region_status, 'verified', '공식 법정동과 맞는 주소는 지역만 확인');
  assert.equal(result.venue.sigungu_name, '제물포구');
  assert.equal(result.eventSource.provider, 'tourapi');
  assert.equal('source_url' in result.eventSource, false, '추정 링크를 만들지 않는다');
  assert.equal(result.regionCheck.status, 'verified');

  const bare = mapTourEvent(concert, { today: '2026-11-11' });
  assert.equal(bare.disposition, 'review_pending', '장소명이 없으면 저장하지 않는다');
  assert.equal(bare.reason, 'missing_venue');
  const noDescription = mapTourEvent(concert, { intro: { eventplace: '인사동 공연장' }, today: '2026-11-11' });
  assert.equal(noDescription.disposition, 'needs_review');
  assert.match(noDescription.reason, /카테고리 미정/);
  assert.match(noDescription.reason, /설명 없음/);
  assert.equal(bare.event.description, null);
  assert.equal(bare.event.details.official_url, null);
  assert.equal(mapTourEvent({ ...market, lDongRegnCd: '26' }, { today: '2026-11-11' }).disposition, 'excluded');
  assert.equal(mapTourEvent({ ...market, eventstartdate: '20261001', eventenddate: '20261101' }, { today: '2026-11-11' }).reason, 'already_ended');
  assert.equal(mapTourEvent({ ...market, eventenddate: '20261301' }).reason, 'invalid_event_dates');
  assert.equal(mapTourEvent({ ...market, contentid: '' }).reason, 'missing_identity');
});

function fakeFetcher(pages, calls = []) {
  return async url => {
    calls.push(url);
    const operation = url.pathname.split('/').pop();
    if (operation === 'searchFestival2') {
      const items = pages[url.searchParams.get('lDongRegnCd')] || [];
      return Response.json({ response: { header: { resultCode: '0000', resultMsg: 'OK' }, body: { items: items.length ? { item: items } : '', totalCount: items.length } } });
    }
    if (operation === 'detailCommon2') return Response.json({ response: { header: { resultCode: '0000' }, body: { items: { item: [{ overview: '설명' }] }, totalCount: 1 } } });
    return new Response('<OpenAPI_ServiceResponse>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</OpenAPI_ServiceResponse>', { status: 200 });
  };
}

test('미리보기는 수도권 세 지역만 조회해 중복을 없애고 상세 조회 실패를 기록하며 키를 결과에 남기지 않는다', async () => {
  const calls = [];
  const source = createTourSource({ key: 'secret-key', fetcher: fakeFetcher({ '11': [concert], '41': [fireworks], '28': [market, market] }, calls), retryDelay: 0 });
  const result = await previewTourEvents({ source, today: '2026-11-11' });
  assert.equal(result.fetched, 3);
  assert.deepEqual(result.byCategory, { 미정: 1, festival: 1, '미정(추천:flea_market)': 1 });
  assert.ok(result.failures.some(failure => failure.step === 'detailIntro2' && failure.kind === 'key_error'));
  assert.equal(JSON.stringify(result).includes('secret-key'), false);
  assert.deepEqual([...new Set(calls.filter(url => url.pathname.endsWith('searchFestival2')).map(url => url.searchParams.get('lDongRegnCd')))].sort(), ['11', '28', '41']);
  assert.ok(calls.every(url => url.searchParams.get('_type') === 'json' && url.searchParams.get('MobileApp')));
  await assert.rejects(previewTourEvents({ source, today: '2026-11-11', regions: ['26'] }), /11, 41, 28/);
  assert.throws(() => createTourSource({ key: '' }), /TOUR_API_KEY/);
});

test('박람회·페어는 축제 추천(장르 박람회)으로 시험 포함하고 --no-expo로 제외할 수 있다', () => {
  const fair = { ...concert, title: '2026 인천국제디자인페어(INDEF)', lclsSystm3: 'EV030200' };
  const included = classifyTourEvent(fair);
  assert.deepEqual([included.category, included.suggested, included.genre], [null, 'festival', '박람회']);
  assert.equal(classifyTourEvent({ ...concert, title: '비건·할랄뷰티페어', lclsSystm3: 'EV030100' }).genre, '박람회');
  assert.equal(classifyTourEvent({ ...concert, title: '2026 대한민국 우리술 대축제', lclsSystm3: 'EV030200' }).genre, '박람회');
  assert.equal(classifyTourEvent({ ...concert, title: '20세기 사진 거장전', lclsSystm3: 'EV030100' }).suggested, null, '전시는 박람회로 보지 않는다');
  const mapped = mapTourEvent(fair, { today: '2026-11-11' });
  assert.equal(mapped.event.details.genre, '박람회');
  assert.equal(mapped.suggestedCategory, 'festival');
  assert.equal(mapTourEvent(fair, { today: '2026-11-11', includeExpo: false }).reason, 'expo_excluded');
});

import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { writeTourPreview } from '../lib/ingestion/tour-store.js';
import { createAdminEventsService, validateNewEvent } from '../lib/admin-events.js';

const intro = { eventplace: '인천 상상플랫폼 1관·2관', playtime: '11:00~19:00' };
const common = { overview: '월미도에서 열리는 빈티지 크리스마스 마켓입니다.' };

test('TourAPI 저장 함수는 임시 DB에서 초안만 만들고 재수집은 덮어쓰지 않으며 미분류 게시를 막는다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.role() returns text language sql stable as $$ select current_user::text $$;
      create role anon; create role authenticated; create role service_role bypassrls;
      grant usage on schema auth to anon, authenticated, service_role;`);
    for (const name of ['20261109_seoul_events.sql', '20261110_metropolitan_events.sql', '20261110_performance_category_draft.sql',
      '20261110_kopis_ingestion_rpc.sql', '20261111_event_admin_audit_draft.sql', '20261111_tourapi_ingestion_draft.sql']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    await db.exec('grant usage on schema public to service_role, authenticated');
    const unclassified = mapTourEvent(market, { common, intro, today: '2026-11-11', collectedAt: '2026-11-11T00:00:00Z' });
    const festival = mapTourEvent(fireworks, { common, intro: { eventplace: '운정호수공원 일대' }, today: '2026-11-11', collectedAt: '2026-11-11T00:00:00Z' });
    assert.equal(unclassified.event.category, 'unclassified');
    assert.equal(unclassified.event.details.suggested_category, 'flea_market');
    const call = item => db.query('select public.ingest_tourapi_event($1,$2,$3,$4,$5) as outcome',
      [runId, JSON.stringify(item.event), JSON.stringify(item.venue), JSON.stringify(item.eventSource), JSON.stringify({ event: item.event, venue: item.venue })]);
    await db.exec('set role service_role');
    const runId = (await db.query(`insert into public.ingestion_runs(provider,status,target_start_date) values ('tourapi','running','2026-11-11') returning id`)).rows[0].id;
    assert.equal((await call(unclassified)).rows[0].outcome, 'created');
    assert.equal((await call(festival)).rows[0].outcome, 'created');
    assert.equal((await call(unclassified)).rows[0].outcome, 'unchanged');
    const changed = { ...unclassified, event: { ...unclassified.event, title: '제목 변경' } };
    assert.equal((await call(changed)).rows[0].outcome, 'review_pending');
    await assert.rejects(call({ ...festival, eventSource: { ...festival.eventSource, provider: 'kopis' } }), /Invalid TourAPI/);
    await assert.rejects(call({ ...festival, event: { ...festival.event, publication_status: 'published' } }), /Invalid TourAPI/);
    await db.exec('reset role');
    const rows = (await db.query(`select e.title, e.category, e.publication_status, v.region_status, v.location_status, v.sigungu_name, s.needs_review
      from public.events e join public.venues v on v.id = e.venue_id join public.event_sources s on s.event_id = e.id order by e.title`)).rows;
    assert.deepEqual(rows, [
      { title: '오슬로우 빈티지 크리스마스 마켓', category: 'unclassified', publication_status: 'draft', region_status: 'verified', location_status: 'unverified', sigungu_name: '제물포구', needs_review: true },
      { title: '운정호수공원 불꽃축제', category: 'festival', publication_status: 'draft', region_status: 'verified', location_status: 'unverified', sigungu_name: '파주시', needs_review: false },
    ], '재수집 변경은 행사를 덮어쓰지 않고 검토 표시만 한다');
    await db.exec(`update public.venues set location_status = 'verified'`);
    await assert.rejects(db.exec(`update public.events set publication_status = 'published' where category = 'unclassified'`), /unclassified_not_published/);
    await db.exec(`update public.events set publication_status = 'published' where category = 'festival'`);
    await db.exec('set role authenticated');
    await assert.rejects(call(festival), /permission denied|Service role required/);
  } finally { await db.close(); }
});

test('저장 단계는 ready·needs_review만 보내고 나머지는 기록하며 실패를 집계한다', async () => {
  const calls = [];
  const store = {
    startRun: async () => 'run', finishRun: async (_id, summary) => calls.push(['finish', summary.created, summary.failed]),
    recordItem: async (_id, item) => calls.push(['record', item.disposition, item.reason]),
    commitOne: async (_id, item) => { if (item.externalId === 'bad') throw new Error('x'); return item.externalId === 'old' ? 'unchanged' : 'created'; },
  };
  const preview = { today: '2026-11-11', items: [
    { disposition: 'ready', externalId: '1' }, { disposition: 'needs_review', externalId: 'old' },
    { disposition: 'needs_review', externalId: 'bad' }, { disposition: 'excluded', externalId: '2', reason: 'already_ended' },
    { disposition: 'review_pending', externalId: '3', reason: 'missing_venue' }] };
  const summary = await writeTourPreview({ store, preview });
  assert.deepEqual([summary.created, summary.unchanged, summary.failed, summary.excluded, summary.skipped], [1, 1, 1, 1, 1]);
  assert.deepEqual(calls.at(-1), ['finish', 1, 1]);
  assert.ok(calls.some(call => call[0] === 'record' && call[1] === 'failed' && call[2] === 'save_failed'));
});

test('관리자는 미분류를 직접 등록하거나 게시할 수 없다', async () => {
  assert.throws(() => validateNewEvent({ title: 'x', category: 'unclassified', start_date: '2026-11-21', end_date: '2026-11-21',
    details: { source_name: 's' }, venue: { name: 'v', address: '서울특별시 종로구 세종대로 1' } }), /카테고리/);
  const client = { auth: { getUser: async () => ({ data: { user: { id: 'a' } }, error: null }) }, rpc: async () => ({ data: true, error: null }),
    from: () => ({ select() { return this; }, limit: async () => ({ data: [], error: null }) }) };
  await assert.rejects(createAdminEventsService(client).setPublication({ id: 'e', category: 'unclassified', title: 't', start_date: '2026-11-21', end_date: '2026-11-21',
    venues: { region_status: 'verified', location_status: 'verified' } }, true), /카테고리를 지정/);
});

test('TourAPI 사전·사후 점검 SQL은 임시 DB에서 모든 항목이 참이다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.role() returns text language sql stable as $$ select current_user::text $$;
      create role anon; create role authenticated; create role service_role bypassrls;
      grant usage on schema auth to anon, authenticated, service_role;`);
    for (const name of ['20261109_seoul_events.sql', '20261110_metropolitan_events.sql', '20261110_performance_category_draft.sql',
      '20261110_kopis_ingestion_rpc.sql', '20261111_event_admin_audit_draft.sql']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    await db.exec(`insert into auth.users values ('11111111-1111-4111-8111-111111111111','admin@example.test');
      insert into public.event_admins(user_id) values ('11111111-1111-4111-8111-111111111111');`);
    const pre = (await db.query(await readFile(new URL('../supabase/preflight_tourapi.sql', import.meta.url), 'utf8'))).rows[0];
    assert.ok(Object.values(pre).every(value => value === true), JSON.stringify(pre));
    await db.exec(await readFile(new URL('../supabase/migrations/20261111_tourapi_ingestion_draft.sql', import.meta.url), 'utf8'));
    const post = (await db.query(await readFile(new URL('../supabase/postflight_tourapi.sql', import.meta.url), 'utf8'))).rows[0];
    assert.ok(Object.values(post).every(value => value === true), JSON.stringify(post));
    await assert.rejects(db.exec(await readFile(new URL('../supabase/migrations/20261111_tourapi_ingestion_draft.sql', import.meta.url), 'utf8')), /already exists/);
  } finally { await db.close(); }
});
