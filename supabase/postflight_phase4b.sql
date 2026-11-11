-- Read-only checks after the approved audit migration. All flags must be true.
select
  to_regclass('public.event_admin_actions') is not null as audit_table_present,
  (select relrowsecurity from pg_class where oid = 'public.event_admin_actions'::regclass) as audit_rls_enabled,
  exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'event_admin_actions' and policyname = 'event_admin_actions_read'
      and qual like '%is_seoul_event_admin%'
  ) as admin_read_policy_present,
  not has_table_privilege('anon', 'public.event_admin_actions', 'SELECT') as anon_read_denied,
  not has_table_privilege('authenticated', 'public.event_admin_actions', 'INSERT') as client_write_denied,
  has_table_privilege('service_role', 'public.event_admin_actions', 'INSERT') as service_audit_write_enabled,
  exists (
    select 1 from pg_constraint where conrelid = 'public.events'::regclass
      and conname = 'events_published_dates_check'
  ) as published_dates_check_present,
  exists (
    select 1 from pg_constraint where conrelid = 'public.venues'::regclass
      and conname = 'venues_verified_coordinates_check'
  ) as verified_coordinates_check_present,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.events'::regclass
      and tgname = 'events_admin_audit' and not tgisinternal
  ) as publication_trigger_present,
  exists (
    select 1 from pg_trigger where tgrelid = 'public.event_sources'::regclass
      and tgname = 'event_sources_admin_audit' and not tgisinternal
  ) as source_review_trigger_present,
  not has_function_privilege('anon', 'public.log_event_publication_action()', 'EXECUTE') as anon_trigger_execution_denied,
  not has_function_privilege('authenticated', 'public.log_event_source_review()', 'EXECUTE') as client_trigger_execution_denied;
