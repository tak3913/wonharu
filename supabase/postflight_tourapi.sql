-- Read-only checks after 20261111_tourapi_ingestion_draft.sql. Every column must be true.
select
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ingest_tourapi_event' and p.prosecdef = false) as function_security_invoker,
  not has_function_privilege('anon', 'public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb)', 'execute') as anon_cannot_execute,
  not has_function_privilege('authenticated', 'public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb)', 'execute') as authenticated_cannot_execute,
  has_function_privilege('service_role', 'public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb)', 'execute') as service_role_can_execute,
  exists (select 1 from pg_constraint where conname = 'events_category_check' and pg_get_constraintdef(oid) like '%unclassified%') as category_check_updated,
  exists (select 1 from pg_constraint where conname = 'events_unclassified_not_published_check') as unclassified_publish_blocked,
  not exists (select 1 from public.events where category = 'unclassified' and publication_status = 'published') as no_published_unclassified;
