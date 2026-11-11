import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMetropolitanAddress } from '../lib/ingestion/metropolitan-regions.js';
import { mapKopisPerformance } from '../lib/ingestion/kopis-mapping.js';
import { createKopisSource, splitDateRange } from '../lib/ingestion/kopis-source.js';
import { decideKopisChange, runKopisIngestion } from '../lib/ingestion/kopis-runner.js';
import { spawnSync } from 'node:child_process';

const detail = (id, venueId = 'FC123456', overrides = {}) => ({
  mt20id: id, mt10id: venueId, prfnm: `공연 ${id}`,
  prfpdfrom: '2026.11.10', prfpdto: '2026.11.12', prfstate: '공연예정',
  ...overrides,
});
const facility = (id, address) => ({ mt10id: id, fcltynm: `공연장 ${id}`, adres: address });
const categories = id => ({ [id]: { category: 'indoor_performance', evidenceUrl: 'https://example.org/evidence' } });
const mapped = (id = 'PF123456', address = '서울특별시 강남구 테헤란로 1') =>
  mapKopisPerformance(detail(id), facility('FC123456', address), { categories: categories('FC123456') });

test('공식 법정동 코드로 서울, 수원시 영통구, 인천을 검증한다', () => {
  const seoul = resolveMetropolitanAddress('서울특별시 강남구 테헤란로 1');
  const suwon = resolveMetropolitanAddress('경기도 수원시 영통구 광교로 1');
  const incheon = resolveMetropolitanAddress('인천광역시 연수구 송도동 1');
  assert.equal(seoul.sigungu_code, '1168000000');
  assert.equal(suwon.city_code, '4111000000');
  assert.equal(suwon.district_code, '4111700000');
  assert.equal(suwon.sigungu_name, '수원시 영통구');
  assert.equal(incheon.sigungu_code, '2818500000');
});

test('인천 옛 서구의 청라동만 공식 개편 후 서해구로 연결한다', () => {
  const oldAddress = '인천광역시 서구 청라대로 20 (청라동)';
  const mapped = resolveMetropolitanAddress(oldAddress);
  assert.equal(mapped.status, 'verified');
  assert.equal(mapped.sigungu_code, '2827500000');
  assert.equal(mapped.sigungu_name, '서해구');
  assert.equal(mapped.address, oldAddress);
  assert.equal(resolveMetropolitanAddress('인천광역시 서구 검단로 1 (당하동)').status, 'review_pending');
});

test('수도권 외는 제외하고 주소·코드가 불명확하면 검토 대기한다', () => {
  assert.equal(resolveMetropolitanAddress('부산광역시 해운대구 우동 1').status, 'excluded');
  assert.equal(resolveMetropolitanAddress('경기도 수원시 없는구 1').status, 'review_pending');
  assert.equal(resolveMetropolitanAddress('공연장 1층').status, 'review_pending');
  assert.equal(resolveMetropolitanAddress('').reason, 'missing_address');
});

test('일반 공연은 형태 미확정과 원본 장르를 보존하며 회차를 만들지 않는다', () => {
  const item = mapKopisPerformance(detail('PF123456', 'FC123456', { genrenm: '뮤지컬' }),
    facility('FC123456', '서울특별시 강남구 테헤란로 1'));
  assert.equal(item.disposition, 'ready');
  assert.equal(item.event.category, 'performance');
  assert.equal(item.event.details.performance_form, 'unknown');
  assert.equal(item.event.details.genre, '뮤지컬');
  assert.equal(item.event.publication_status, undefined);
  assert.equal(item.event.start_date, '2026-11-10');
  assert.equal(item.event.end_date, '2026-11-12');
  assert.deepEqual(item.occurrences, []);
  assert.equal(mapped().event.details.performance_form, 'indoor');
  assert.equal(mapKopisPerformance(detail('PF123456'), facility('FC123456', '서울특별시 강남구 역삼동'),
    { categories: { FC123456: { form: 'street' } } }).event.details.performance_form, 'unknown');
});

test('주소 검증 전에는 공연장명이나 목록 area를 근거로 저장하지 않는다', () => {
  const item = mapKopisPerformance(detail('PF123456', 'FC123456', { area: '서울' }),
    facility('FC123456', ''), { categories: categories('FC123456') });
  assert.equal(item.disposition, 'review_pending');
  assert.equal(item.reason, 'missing_address');
});

test('출처 스냅샷과 게시 상태로 신규·중복·변경·검토를 구별한다', () => {
  const item = mapped();
  const source = { source_snapshot: { event: item.event, venue: item.venue }, events: { publication_status: 'draft' } };
  assert.equal(decideKopisChange(item, null), 'create');
  assert.equal(decideKopisChange(item, source), 'unchanged');
  assert.equal(decideKopisChange(item, { ...source, source_snapshot: {
    venue: Object.fromEntries(Object.entries(item.venue).reverse()),
    event: Object.fromEntries(Object.entries(item.event).reverse()),
  } }), 'unchanged');
  const changed = { ...item, event: { ...item.event, title: '수정된 공연' } };
  assert.equal(decideKopisChange(changed, source), 'update');
  assert.equal(decideKopisChange(changed, { ...source, events: { publication_status: 'published' } }), 'review_pending');
  assert.equal(decideKopisChange(changed, { ...source, events: { publication_status: 'archived' } }), 'review_pending');
});

test('KOPIS 31일 제한에 맞춰 날짜를 나누고 100건 초과 요청을 거부한다', async () => {
  assert.deepEqual(splitDateRange('2026-11-01', '2026-12-10'), [
    ['2026-11-01', '2026-12-01'], ['2026-12-02', '2026-12-10'],
  ]);
  const source = createKopisSource({ key: 'test', fetcher: async () => { throw Error('called'); } });
  await assert.rejects(source.list('2026-11-01', '2026-11-02', 1, 101), /페이지 범위/);
});

test('일시적인 API 실패를 제한적으로 재시도하고 키를 오류에 포함하지 않는다', async () => {
  let calls = 0;
  const source = createKopisSource({ key: 'test-secret', retryDelay: 0, fetcher: async () => {
    calls++;
    return calls === 1 ? { ok: false, status: 503 } : { ok: true, text: async () => '<dbs></dbs>' };
  } });
  assert.deepEqual(await source.list('2026-11-01', '2026-11-02', 1), []);
  assert.equal(calls, 2);
  const failed = createKopisSource({ key: 'test-secret', retryDelay: 0,
    fetcher: async () => ({ ok: false, status: 401 }) });
  await assert.rejects(failed.list('2026-11-01', '2026-11-02', 1), error =>
    error.status === 401 && !error.message.includes('test-secret'));
});

test('유효한 상세 ID의 간헐적 HTTP 400을 제한적으로 재시도한다', async () => {
  let calls = 0;
  const source = createKopisSource({ key: 'test-secret', retryDelay: 0, fetcher: async () => {
    calls++;
    return calls === 1 ? { ok: false, status: 400 } :
      { ok: true, text: async () => '<dbs><db><mt20id>PF305934</mt20id></db></dbs>' };
  } });
  assert.equal((await source.performance('PF305934')).mt20id, 'PF305934');
  assert.equal(calls, 2);
  await assert.rejects(source.performance('invalid'), error => error.kind === 'invalid_id');
  assert.equal(calls, 2);
});

test('dry-run은 쓰기 없이 지역·중복·오류를 집계하고 공연장을 ID로 캐시한다', async () => {
  let venueCalls = 0;
  let writes = 0;
  const ids = ['PF111111', 'PF222222', 'PF333333', 'PF444444', 'PF555555', 'PF666666'];
  const addresses = {
    PF111111: '서울특별시 강남구 테헤란로 1',
    PF222222: '서울특별시 강남구 테헤란로 1',
    PF333333: '경기도 수원시 영통구 광교로 1',
    PF444444: '인천광역시 연수구 송도동 1',
    PF555555: '부산광역시 해운대구 우동 1',
    PF666666: '',
  };
  const source = {
    list: async (_a, _b, page) => page === 1 ? ids.map(mt20id => ({ mt20id })) : [],
    performance: async id => detail(id, id === 'PF111111' || id === 'PF222222' ? 'FC999999' : `FC${id.slice(2)}`),
    venue: async id => { venueCalls++; const owner = id === 'FC999999' ? 'PF111111' : `PF${id.slice(2)}`;
      return facility(id, addresses[owner]); },
  };
  const store = {
    findSource: async id => id === 'PF111111' ? { source_snapshot: { event: {}, venue: {} }, events: { publication_status: 'draft' } } : null,
    startRun: async () => { writes++; }, commitOne: async () => { writes++; },
    recordItem: async () => { writes++; }, finishRun: async () => { writes++; },
  };
  const allCategories = Object.fromEntries(['FC999999', 'FC333333', 'FC444444', 'FC555555', 'FC666666']
    .map(id => [id, categories(id)[id]]));
  const result = await runKopisIngestion({ source, start: '2026-11-01', end: '2026-11-02',
    categories: allCategories, store, dryRun: true });
  assert.equal(result.candidateCount, 6);
  assert.deepEqual(result.regions, { seoul: 2, gyeonggi: 1, incheon: 1 });
  assert.equal(result.outsideCount, 1);
  assert.equal(result.addressUnknownCount, 1);
  assert.equal(result.duplicateEstimate, 1);
  assert.equal(result.plannedUpdateCount, 1);
  assert.equal(result.plannedCreateCount, 3);
  assert.equal(venueCalls, 5);
  assert.equal(writes, 0);
});

test('상세 일부 실패해도 나머지 공연을 처리한다', async () => {
  const source = {
    list: async () => [{ mt20id: 'PF111111' }, { mt20id: 'PF222222' }],
    performance: async id => { if (id === 'PF111111') throw Error('temporary'); return detail(id); },
    venue: async () => facility('FC123456', '서울특별시 강남구 역삼동'),
  };
  const result = await runKopisIngestion({ source, start: '2026-11-01', end: '2026-11-01',
    categories: categories('FC123456') });
  assert.equal(result.failedCount, 1);
  assert.equal(result.plannedCreateCount, 1);
});

test('목록의 다음 페이지까지 순회하고 실패한 페이지를 오류로 남긴다', async () => {
  const requested = [];
  const source = {
    list: async (_a, _b, page) => {
      requested.push(page);
      if (page === 1) return [{ mt20id: 'PF111111' }, { mt20id: 'PF222222' }];
      throw Error('temporary');
    },
    performance: async id => detail(id),
    venue: async () => facility('FC123456', '인천광역시 연수구 송도동'),
  };
  const result = await runKopisIngestion({ source, start: '2026-11-01', end: '2026-11-01',
    rows: 2, categories: categories('FC123456') });
  assert.deepEqual(requested, [1, 2]);
  assert.equal(result.candidateCount, 2);
  assert.equal(result.failedCount, 1);
  assert.equal(result.errors[0].reason, 'list_failed');
});

test('시험 모드는 세 ID·처리 건수·페이지 상한을 검증하고 CLI도 초과를 차단한다', async () => {
  const source = { list: async () => { throw Error('must not fetch'); } };
  const options = { source, start: '2026-11-10', end: '2026-11-10' };
  await assert.rejects(runKopisIngestion({ ...options,
    trial: { ids: ['PF1','PF2','PF3','PF4'], maxItems: 3, maxPages: 1 } }), /최대 3개/);
  await assert.rejects(runKopisIngestion({ ...options,
    trial: { ids: ['PF1','PF2'], maxItems: 1, maxPages: 1 } }), /최대 3개/);
  await assert.rejects(runKopisIngestion({ ...options,
    trial: { ids: ['PF1'], maxItems: 1, maxPages: 4 } }), /최대 3개/);
  const cli = spawnSync(process.execPath, ['scripts/ingest-kopis.js','--start','2026-11-10',
    '--end','2026-11-10','--trial','--ids','PF1,PF2,PF3,PF4','--limit','3','--max-pages','1'],
  { cwd: new URL('../', import.meta.url), env: { ...process.env, KOPIS_API_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: '' }, encoding: 'utf8' });
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /최대 3개/);
});

test('시험 모드는 허용 ID만 처리하고 목록 조회를 두 페이지·20행으로 제한한다', async () => {
  const pages = [];
  const details = [];
  let writes = 0;
  const source = {
    list: async (_a, _b, page, rows) => {
      pages.push([page, rows]);
      return page === 1 ? Array.from({ length: 20 }, (_, i) => ({ mt20id: `PF${100000+i}` }))
        : [{ mt20id: 'PF222222' }, { mt20id: 'PF333333' }, { mt20id: 'PF444444' }];
    },
    performance: async id => { details.push(id); return detail(id, `FC${id.slice(2)}`); },
    venue: async id => facility(id, '인천광역시 연수구 송도동 1'),
  };
  const store = { findSource: async () => null, startRun: async () => { writes++; } };
  const result = await runKopisIngestion({ source, start: '2026-11-10', end: '2026-11-10',
    trial: { ids: ['PF222222','PF333333'], maxItems: 2, maxPages: 2 },
    maxPages: 200, rows: 100, store, dryRun: true });
  assert.deepEqual(pages, [[1,20],[2,20]]);
  assert.deepEqual(details, ['PF222222','PF333333']);
  assert.equal(result.candidateCount, 2);
  assert.equal(result.plannedCreateCount, 2);
  assert.equal(result.trialPagesRead, 2);
  assert.equal(writes, 0);
});

test('시험 허용 ID가 목록 상한 안에 없으면 DB 실행 이력도 시작하지 않는다', async () => {
  let writes = 0;
  const pages = [];
  const source = {
    list: async (_a, _b, page, rows) => { pages.push([page, rows]);
      return Array.from({ length: 20 }, (_, i) => ({ mt20id: `PF${page}${i}` })); },
    performance: async () => { throw Error('must not fetch detail'); },
  };
  const store = { startRun: async () => { writes++; }, commitOne: async () => { writes++; },
    finishRun: async () => { writes++; } };
  const result = await runKopisIngestion({ source, start: '2026-11-10', end: '2026-11-10',
    trial: { ids: ['PF999999'], maxItems: 1, maxPages: 2 }, store, dryRun: false,
    maxPages: 200, rows: 100 });
  assert.deepEqual(pages, [[1,20],[2,20]]);
  assert.deepEqual(result.trialMissingIds, ['PF999999']);
  assert.equal(result.candidateCount, 0);
  assert.equal(writes, 0);
});

test('허용된 목록 ID와 상세 응답 ID가 다르면 다른 공연을 저장하지 않는다', async () => {
  let commits = 0;
  const source = {
    list: async () => [{ mt20id: 'PF111111' }],
    performance: async () => detail('PF999999'),
    venue: async () => { throw Error('venue must not be fetched'); },
  };
  const store = { startRun: async () => 'fake-run', commitOne: async () => { commits++; },
    recordItem: async () => {}, finishRun: async () => {} };
  const result = await runKopisIngestion({ source, start: '2026-11-10', end: '2026-11-10',
    trial: { ids: ['PF111111'], maxItems: 1, maxPages: 1 }, store, dryRun: false });
  assert.equal(result.items[0].reason, 'performance_id_mismatch');
  assert.equal(commits, 0);
});

test('가짜 저장소에 두 번 수집해도 두 번째는 중복으로 처리하고 게시 변경은 검토한다', async () => {
  let sourceRow = null;
  let title = '첫 제목';
  let writes = 0;
  let itemLogs = 0;
  const source = {
    list: async () => [{ mt20id: 'PF123456' }],
    performance: async () => detail('PF123456', 'FC123456', { prfnm: title }),
    venue: async () => facility('FC123456', '서울특별시 강남구 역삼동'),
  };
  const store = {
    findSource: async () => sourceRow,
    startRun: async () => 'fake-run',
    commitOne: async (_runId, item, sourceSnapshot) => {
      writes++;
      if (!sourceRow) {
        sourceRow = { source_snapshot: sourceSnapshot, events: { publication_status: 'draft' } };
        return 'created';
      }
      if (sourceRow.events.publication_status === 'published') return 'review_pending';
      return 'unchanged';
    },
    recordItem: async () => { itemLogs++; }, finishRun: async () => {},
  };
  const options = { source, start: '2026-11-10', end: '2026-11-10',
    categories: categories('FC123456'), store, dryRun: false,
    trial: { ids: ['PF123456'], maxItems: 1, maxPages: 1 } };
  const first = await runKopisIngestion(options);
  const second = await runKopisIngestion(options);
  assert.equal(first.createdCount, 1);
  assert.equal(second.plannedCreateCount, 0);
  assert.equal(second.unchangedCount, 1);
  sourceRow.events.publication_status = 'published';
  title = '변경된 제목';
  const third = await runKopisIngestion(options);
  assert.equal(third.reviewPendingCount, 1);
  assert.equal(third.updatedCount, 0);
  assert.equal(itemLogs, 1);
  assert.equal(writes, 3);
});
