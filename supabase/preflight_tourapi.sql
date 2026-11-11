-- Read-only checks before 20261111_tourapi_ingestion_draft.sql. Every column must be true.
select
  to_regclass('public.event_admin_actions') is not null as audit_migration_applied,
  to_regclass('public.venue_sources') is not null as venue_sources_present,
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ingest_tourapi_event') as tourapi_function_absent,
  exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass and conname = 'events_category_check'
    and pg_get_constraintdef(oid) like '%performance%' and pg_get_constraintdef(oid) not like '%unclassified%') as category_check_expected,
  not exists (select 1 from pg_constraint where conname = 'events_unclassified_not_published_check') as unclassified_check_absent,
  not exists (select 1 from public.event_sources where provider = 'tourapi') as no_tourapi_rows,
  exists (select 1 from public.event_admins) as admin_registered;
