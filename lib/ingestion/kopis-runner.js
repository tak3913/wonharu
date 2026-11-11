import { mapKopisPerformance } from './kopis-mapping.js';
import { splitDateRange } from './kopis-source.js';
import { isDeepStrictEqual } from 'node:util';

function snapshot(item) { return { event: item.event, venue: item.venue }; }
function same(a, b) { return isDeepStrictEqual(a, b); }
const failure = (externalId, reason) => ({ disposition: 'failed', externalId, reason });

export function validateTrialScope(trial) {
  if (trial == null) return null;
  const ids = trial.ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 3
    || ids.some(id => typeof id !== 'string' || !/^PF[0-9]+$/.test(id))
    || new Set(ids).size !== ids.length
    || !Number.isInteger(trial.maxItems) || trial.maxItems < 1 || trial.maxItems > 3
    || ids.length > trial.maxItems
    || !Number.isInteger(trial.maxPages) || trial.maxPages < 1 || trial.maxPages > 3) {
    throw new Error('시험 수집에는 중복 없는 공연 ID 최대 3개, 처리 상한 1~3건, 목록 상한 1~3페이지가 필요합니다.');
  }
  return { ids: [...ids], maxItems: trial.maxItems, maxPages: trial.maxPages };
}

export function decideKopisChange(item, existing) {
  if (!existing) return 'create';
  if (same(snapshot(item), existing.source_snapshot)) return 'unchanged';
  return ['published', 'archived'].includes(existing.events?.publication_status) ? 'review_pending' : 'update';
}

export async function runKopisIngestion({
  source, start, end, categories = {}, store = null, dryRun = true,
  onProgress = () => {}, maxPages = 200, rows = 100, trial = null,
}) {
  if (!source) throw new Error('KOPIS 소스가 필요합니다.');
  const scope = validateTrialScope(trial);
  if (!dryRun && (!store?.startRun || !store?.commitOne || !store?.finishRun)) {
    throw new Error('저장 모드에는 서버 전용 저장소가 필요합니다.');
  }
  const windows = splitDateRange(start, end);
  if (scope && (windows.length !== 1
    || (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) > 6 * 86400000)) {
    throw new Error('시험 수집 기간은 최대 7일이어야 합니다.');
  }
  const result = {
    targetStart: start, targetEnd: end, dryRun, candidateCount: 0,
    trial: scope, trialPagesRead: 0, trialMissingIds: [],
    regions: { seoul: 0, gyeonggi: 0, incheon: 0 },
    outsideCount: 0, addressUnknownCount: 0, reviewPendingCount: 0,
    duplicateEstimate: store?.findSource ? 0 : null,
    plannedCreateCount: 0, plannedUpdateCount: 0, unchangedCount: 0,
    createdCount: 0, updatedCount: 0, failedCount: 0, errors: [], items: [],
  };
  let activeSource = source;
  let pageLimit = maxPages;
  let pageRows = rows;
  if (scope) {
    const allowed = new Set(scope.ids);
    const found = new Set();
    for (let page = 1; page <= scope.maxPages; page++) {
      let listings;
      try { listings = await source.list(start, end, page, 20); }
      catch (error) {
        result.failedCount++;
        result.errors.push({ reason: 'list_failed', page, kind: error.kind || 'unknown' });
        return result;
      }
      result.trialPagesRead++;
      for (const listing of listings) {
        const id = typeof listing.mt20id === 'string' ? listing.mt20id.trim() : '';
        if (allowed.has(id)) found.add(id);
      }
      if (found.size === allowed.size || listings.length < 20) break;
    }
    result.trialMissingIds = scope.ids.filter(id => !found.has(id));
    if (result.trialMissingIds.length) {
      result.failedCount++;
      result.errors.push({ reason: 'trial_ids_not_found' });
      return result;
    }
    activeSource = { ...source, list: async () => scope.ids.map(mt20id => ({ mt20id })) };
    pageLimit = 1;
    pageRows = 20;
  }
  const seen = new Set();
  const facilities = new Map();
  const runId = dryRun ? null : await store.startRun(start, end);
  try {
    for (const [from, to] of windows) {
      for (let page = 1; page <= pageLimit; page++) {
        let listings;
        try { listings = await activeSource.list(from, to, page, pageRows); }
        catch (error) {
          result.failedCount++;
          result.errors.push({ reason: 'list_failed', window: `${from}/${to}`, page, kind: error.kind || 'unknown' });
          break;
        }
        if (!listings.length) break;
        for (const listing of listings) {
          const id = typeof listing.mt20id === 'string' ? listing.mt20id.trim() : '';
          if (!id || seen.has(id)) continue;
          seen.add(id);
          result.candidateCount++;
          let item;
          try {
            const detail = await activeSource.performance(id);
            if (!detail) throw new Error('missing_performance_detail');
            if (typeof detail.mt20id !== 'string' || detail.mt20id.trim() !== id) {
              item = { disposition: 'review_pending', externalId: id, reason: 'performance_id_mismatch' };
            } else {
              const venueId = typeof detail.mt10id === 'string' ? detail.mt10id.trim() : '';
              if (!venueId) {
                item = { disposition: 'review_pending', externalId: id, reason: 'missing_facility_id' };
              } else {
                if (!facilities.has(venueId)) facilities.set(venueId, activeSource.venue(venueId));
                const facility = await facilities.get(venueId);
                item = mapKopisPerformance(detail, facility, { categories });
              }
            }
          } catch (error) {
            item = failure(id, error.kind || 'detail_failed');
          }
          if (item.region?.sido_code === '1100000000') result.regions.seoul++;
          if (item.region?.sido_code === '4100000000') result.regions.gyeonggi++;
          if (item.region?.sido_code === '2800000000') result.regions.incheon++;
          if (item.disposition === 'excluded') result.outsideCount++;
          if (['missing_address', 'unknown_province', 'missing_sigungu', 'unmatched_official_code'].includes(item.reason)) result.addressUnknownCount++;
          if (item.disposition === 'review_pending') result.reviewPendingCount++;
          if (item.disposition === 'failed') {
            result.failedCount++;
            result.errors.push({ id, reason: item.reason });
          }
          if (item.disposition === 'ready') {
            try {
              const existing = store?.findSource ? await store.findSource(id) : null;
              if (existing && result.duplicateEstimate != null) result.duplicateEstimate++;
              const action = decideKopisChange(item, existing);
              if (action === 'create') result.plannedCreateCount++;
              else if (action === 'update') result.plannedUpdateCount++;
              else if (action === 'unchanged') result.unchangedCount++;
              else result.reviewPendingCount++;
              if (!dryRun) {
                const outcome = await store.commitOne(runId, item, snapshot(item));
                if (outcome === 'created') result.createdCount++;
                else if (outcome === 'updated') result.updatedCount++;
                else if (outcome === 'unchanged' && action !== 'unchanged') result.unchangedCount++;
                else if (outcome === 'review_pending') {
                  item = { disposition: 'review_pending', externalId: id, reason: 'source_change_needs_review' };
                  if (action !== 'review_pending') result.reviewPendingCount++;
                }
              }
            } catch (error) {
              item = failure(id, error.kind || 'store_failed');
              result.failedCount++;
              result.errors.push({ id, reason: item.reason });
            }
          }
          result.items.push({ id, disposition: item.disposition, reason: item.reason || null });
          if (!dryRun && item.disposition !== 'ready') {
            await store.recordItem(runId, item).catch(() => { result.errors.push({ reason: 'item_log_failed', id }); });
          }
          onProgress(result.candidateCount);
        }
        if (listings.length < pageRows) break;
        if (page === pageLimit) {
          result.failedCount++;
          result.errors.push({ reason: 'page_limit_reached', window: `${from}/${to}` });
        }
      }
    }
  } finally {
    if (!dryRun) await store.finishRun(runId, result);
  }
  return result;
}
