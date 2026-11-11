import { createClient } from '@supabase/supabase-js';

function checked(data, error, operation) {
  if (error) throw new Error(`${operation} 실패`);
  return data;
}

export function createIngestionStore({ url, serviceRoleKey } = {}) {
  if (!url || !serviceRoleKey) throw new Error('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.');
  const client = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return {
    async findSource(id) {
      const { data, error } = await client.from('event_sources')
        .select('source_snapshot,events(publication_status)')
        .eq('provider', 'kopis').eq('external_id', id).maybeSingle();
      return checked(data, error, '출처 조회');
    },
    async startRun(start, end) {
      const { data, error } = await client.from('ingestion_runs')
        .insert({ provider: 'kopis', status: 'running', target_start_date: start, target_end_date: end })
        .select('id').single();
      return checked(data, error, '수집 실행 시작').id;
    },
    async commitOne(runId, item, sourceSnapshot) {
      const { data, error } = await client.rpc('ingest_kopis_metropolitan_event', {
        p_run_id: runId,
        p_event: item.event,
        p_venue: item.venue,
        p_event_source: item.eventSource,
        p_venue_source: item.venueSource,
        p_source_snapshot: sourceSnapshot,
      });
      return checked(data, error, '공연 저장');
    },
    async recordItem(runId, item) {
      const { error } = await client.from('ingestion_run_items').insert({
        run_id: runId, provider: 'kopis', external_id: item.externalId || null,
        disposition: item.disposition, reason_code: item.reason || 'unknown',
      });
      checked(null, error, '항목 기록');
    },
    async finishRun(runId, result) {
      const status = result.failedCount || result.reviewPendingCount ? 'partial' : 'success';
      const { error } = await client.from('ingestion_runs').update({
        status, finished_at: new Date().toISOString(),
        created_count: result.createdCount, updated_count: result.updatedCount,
        duplicate_count: result.duplicateEstimate ?? 0, unchanged_count: result.unchangedCount,
        excluded_count: result.outsideCount, failed_count: result.failedCount,
        error_summary: result.errors.length ? result.errors.map(e => e.reason).join(', ').slice(0, 1000) : null,
      }).eq('id', runId);
      checked(null, error, '수집 실행 종료');
    },
  };
}
