-- READ ONLY. Run after the two approved Phase 3-C2 migrations.
-- Each row must show passed = true before enabling the one-ID trial write.
with function_state as (
  select p.oid, p.prosecdef, p.proconfig, p.proacl
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event'
    and pg_get_function_identity_arguments(p.oid) = 'p_run_id uuid, p_event jsonb, p_venue jsonb, p_event_source jsonb, p_venue_source jsonb, p_source_snapshot jsonb'
), checks as (
  select 'performance_category_enabled' as check_name,
    exists (select 1 from pg_constraint c where c.conrelid = 'public.events'::regclass
      and c.conname = 'events_category_check' and pg_get_constraintdef(c.oid) like '%''performance''%') as passed
  union all select 'performance_form_check_enabled',
    exists (select 1 from pg_constraint c where c.conrelid = 'public.events'::regclass
      and c.conname = 'events_performance_form_check')
  union all select 'single_invoker_rpc',
    (select count(*) = 1 and bool_and(not prosecdef) from function_state)
  union all select 'rpc_search_path_locked',
    (select count(*) = 1 and bool_and(proconfig @> array['search_path=""']) from function_state)
  union all select 'service_role_execute_only',
    (select count(*) = 1 and bool_and(
      has_function_privilege('service_role', oid, 'EXECUTE')
      and not has_function_privilege('anon', oid, 'EXECUTE')
      and not has_function_privilege('authenticated', oid, 'EXECUTE')
      and not exists (select 1 from aclexplode(proacl) acl
        where acl.grantee = 0 and acl.privilege_type = 'EXECUTE')) from function_state)
  union all select 'events_rls_enabled',
    (select relrowsecurity from pg_class where oid = 'public.events'::regclass)
  union all select 'public_events_require_published',
    exists (select 1 from pg_policies where schemaname = 'public'
      and tablename = 'events' and policyname = 'events_read'
      and cmd = 'SELECT' and qual like '%publication_status%published%')
  union all select 'venue_public_read_preserved',
    exists (select 1 from pg_policies where schemaname = 'public'
      and tablename = 'venues' and policyname = 'venues_read' and cmd = 'SELECT')
)
select check_name, coalesce(passed, false) as passed from checks order by check_name;
