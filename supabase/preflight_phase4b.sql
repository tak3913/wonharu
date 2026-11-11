-- Read-only Phase 4-B checks. Every *_safe flag must be true before migration.
select
  to_regclass('public.events') is not null as events_present,
  to_regclass('public.venues') is not null as venues_present,
  to_regclass('public.event_sources') is not null as event_sources_present,
  to_regclass('public.event_admins') is not null as event_admins_present,
  to_regclass('public.event_admin_actions') is null as audit_table_absent,
  not exists (
    select 1 from pg_constraint where conname in
      ('events_published_dates_check', 'venues_verified_coordinates_check')
  ) as audit_checks_absent,
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in
      ('log_event_publication_action', 'log_event_source_review')
  ) as audit_functions_absent,
  (select relrowsecurity from pg_class where oid = 'public.events'::regclass) as events_rls_enabled,
  (select relrowsecurity from pg_class where oid = 'public.event_sources'::regclass) as event_sources_rls_enabled,
  exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'events'
      and policyname = 'events_read' and qual like '%published%'
  ) as published_read_policy_present,
  not exists (
    select 1 from public.events where publication_status = 'published'
      and (start_date is null or end_date is null)
  ) as published_dates_safe,
  not exists (
    select 1 from public.venues where location_status = 'verified'
      and (latitude is null or longitude is null)
  ) as verified_coordinates_safe,
  (select count(*) from public.events) as event_count,
  (select count(*) from public.venues) as venue_count,
  (select count(*) from public.event_admins) as admin_count,
  (select count(*) from auth.users where lower(email) = 'tak3913@gmail.com') as designated_auth_user_count;
