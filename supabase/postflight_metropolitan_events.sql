-- READ ONLY. Run in the target Supabase SQL Editor to audit Phase 3-A.
-- No event rows, account data, or credentials are returned.
with checks(check_name, passed) as (
  select 'old_tables_exist',
    (select count(*) = 6 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in
        ('events','venues','event_occurrences','event_sources','event_submissions','ingestion_runs'))
  union all select 'new_tables_exist',
    to_regclass('public.venue_sources') is not null
    and to_regclass('public.ingestion_run_items') is not null
  union all select 'old_data_still_zero',
    not exists(select 1 from public.events)
    and not exists(select 1 from public.venues)
    and not exists(select 1 from public.event_occurrences)
    and not exists(select 1 from public.event_sources)
    and not exists(select 1 from public.event_submissions)
    and not exists(select 1 from public.ingestion_runs)
  union all select 'new_data_zero',
    not exists(select 1 from public.venue_sources)
    and not exists(select 1 from public.ingestion_run_items)
  union all select 'seoul_checks_removed',
    (select count(*) = 0 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname in
        ('venues_address_check','venues_district_check','venues_check1'))
  union all select 'base_venue_checks_kept',
    (select count(*) = 5 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname in
        ('venues_check','venues_latitude_check','venues_longitude_check',
         'venues_name_check','venues_location_status_check'))
  union all select 'region_columns_added',
    (select count(*) = 10 from information_schema.columns
      where table_schema = 'public' and table_name = 'venues' and column_name in
        ('sido_code','sido_name','sigungu_code','sigungu_name','city_code','city_name',
         'district_code','district_name','address_source','region_status'))
  union all select 'source_columns_added',
    (select count(*) = 3 from information_schema.columns
      where table_schema = 'public' and table_name = 'event_sources' and column_name in
        ('source_snapshot','last_applied_snapshot','needs_review'))
  union all select 'run_columns_added',
    (select count(*) = 5 from information_schema.columns
      where table_schema = 'public' and table_name = 'ingestion_runs' and column_name in
        ('target_start_date','target_end_date','unchanged_count','excluded_count','failed_count'))
  union all select 'new_rls_enabled',
    (select count(*) = 2 from pg_class
      where oid in ('public.venue_sources'::regclass,'public.ingestion_run_items'::regclass)
        and relrowsecurity)
  union all select 'new_admin_read_policies',
    (select count(*) = 2 from pg_policies
      where schemaname = 'public' and policyname in
        ('venue_sources_admin_read','ingestion_run_items_admin_read') and cmd = 'SELECT')
  union all select 'anon_write_denied',
    not has_table_privilege('anon','public.venue_sources','INSERT')
    and not has_table_privilege('anon','public.ingestion_run_items','INSERT')
  union all select 'service_role_write_granted',
    has_table_privilege('service_role','public.venue_sources','INSERT')
    and has_table_privilege('service_role','public.ingestion_run_items','INSERT')
  union all select 'publication_triggers_exist',
    (select count(*) = 2 from pg_trigger where tgname in
      ('events_verified_region_before_publish','venues_keep_published_verified')
      and not tgisinternal)
)
select check_name, passed from checks order by check_name;
