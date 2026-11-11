import { createClient } from '@supabase/supabase-js';

// service_role 전용 TourAPI 저장소. 저장은 ingest_tourapi_event 함수 한 곳에서만 한다(초안 강제).
export function createTourStore({ url, serviceRoleKey, client: injected } = {}) {
  if (!injected && (!url || !serviceRoleKey)) throw new Error('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.');
  const client = injected || createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const checked = (result, operation) => { if (result.error) throw new Error(`${operation} 실패`); return result.data; };
  return {
    async startRun(today) {
      return checked(await client.from('ingestion_runs').insert({ provider: 'tourapi', status: 'running', target_start_date: today })
        .select('id').single(), '수집 실행 시작').id;
    },
    async commitOne(runId, item) {
      const snapshot = { event: item.event, venue: item.venue };
      return checked(await client.rpc('ingest_tourapi_event', { p_run_id: runId, p_event: item.event, p_venue: item.venue,
        p_event_source: item.eventSource, p_source_snapshot: snapshot }), '행사 저장');
    },
    async recordItem(runId, item) {
      checked(await client.from('ingestion_run_items').insert({ run_id: runId, provider: 'tourapi', external_id: item.externalId || null,
        disposition: item.disposition === 'excluded' ? 'excluded' : item.disposition === 'failed' ? 'failed' : 'review_pending',
        reason_code: item.reason || 'unknown', reason_summary: item.title || null }), '항목 기록');
    },
    async finishRun(runId, summary) {
      const status = summary.failed ? 'partial' : 'success';
      checked(await client.from('ingestion_runs').update({ status, finished_at: new Date().toISOString(),
        created_count: summary.created, updated_count: 0, unchanged_count: summary.unchanged,
        excluded_count: summary.excluded, failed_count: summary.failed,
        error_summary: summary.errors.length ? summary.errors.join(', ').slice(0, 1000) : null }).eq('id', runId), '수집 실행 종료');
    },
  };
}

// 미리보기 결과 중 저장 가능한 항목(ready·needs_review)만 초안으로 보낸다.
export async function writeTourPreview({ store, preview }) {
  const summary = { created: 0, unchanged: 0, reviewPending: 0, excluded: 0, skipped: 0, failed: 0, errors: [], items: [] };
  const runId = await store.startRun(preview.today);
  try {
    for (const item of preview.items) {
      if (!['ready', 'needs_review'].includes(item.disposition)) {
        if (item.disposition === 'excluded') summary.excluded++; else summary.skipped++;
        await store.recordItem(runId, item).catch(() => summary.errors.push('item_log_failed'));
        continue;
      }
      try {
        const outcome = await store.commitOne(runId, item);
        if (outcome === 'created') summary.created++;
        else if (outcome === 'unchanged') summary.unchanged++;
        else summary.reviewPending++;
        summary.items.push({ externalId: item.externalId, title: item.title, outcome });
      } catch {
        summary.failed++; summary.errors.push(`save_failed:${item.externalId}`);
        await store.recordItem(runId, { ...item, disposition: 'failed', reason: 'save_failed' }).catch(() => {});
      }
    }
  } finally { await store.finishRun(runId, summary); }
  return summary;
}
