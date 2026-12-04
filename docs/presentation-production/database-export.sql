-- Read-only logical export for the SAIL로 operations owner. Export results as JSON.
-- Backup contents include personal data. Save in a restricted location excluded from Git.
with datasets as (
  select 'achievement_rewards'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."achievement_rewards" t
  union all
  select 'achievements'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."achievements" t
  union all
  select 'boat_items'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."boat_items" t
  union all
  select 'community_rate_limits'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."community_rate_limits" t
  union all
  select 'content_reports'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."content_reports" t
  union all
  select 'course_bookmarks'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_bookmarks" t
  union all
  select 'course_categories'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_categories" t
  union all
  select 'course_category_links'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_category_links" t
  union all
  select 'course_images'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_images" t
  union all
  select 'course_likes'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_likes" t
  union all
  select 'course_stop_images'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_stop_images" t
  union all
  select 'course_stops'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_stops" t
  union all
  select 'course_versions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."course_versions" t
  union all
  select 'courses'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."courses" t
  union all
  select 'daylog_account_flags'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_account_flags" t
  union all
  select 'daylog_admin_actions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_admin_actions" t
  union all
  select 'daylog_notices'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_notices" t
  union all
  select 'daylog_settings'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_settings" t
  union all
  select 'daylog_spot_saves'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_spot_saves" t
  union all
  select 'daylog_spots'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."daylog_spots" t
  union all
  select 'event_admin_actions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."event_admin_actions" t
  union all
  select 'event_admins'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."event_admins" t
  union all
  select 'event_occurrences'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."event_occurrences" t
  union all
  select 'event_sources'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."event_sources" t
  union all
  select 'event_submissions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."event_submissions" t
  union all
  select 'events'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."events" t
  union all
  select 'explorer_profiles'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."explorer_profiles" t
  union all
  select 'ingestion_run_items'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."ingestion_run_items" t
  union all
  select 'ingestion_runs'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."ingestion_runs" t
  union all
  select 'journal_comments'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."journal_comments" t
  union all
  select 'journal_reactions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."journal_reactions" t
  union all
  select 'notification_preferences'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."notification_preferences" t
  union all
  select 'notifications'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."notifications" t
  union all
  select 'places'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."places" t
  union all
  select 'region_stamps'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."region_stamps" t
  union all
  select 'regions'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."regions" t
  union all
  select 'scheduled_courses'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."scheduled_courses" t
  union all
  select 'user_achievements'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_achievements" t
  union all
  select 'user_blocks'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_blocks" t
  union all
  select 'user_boat_items'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_boat_items" t
  union all
  select 'user_boats'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_boats" t
  union all
  select 'user_follows'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_follows" t
  union all
  select 'user_region_stamps'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."user_region_stamps" t
  union all
  select 'venue_sources'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."venue_sources" t
  union all
  select 'venues'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."venues" t
  union all
  select 'voyage_journals'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."voyage_journals" t
  union all
  select 'voyage_photos'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."voyage_photos" t
  union all
  select 'voyage_stops'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."voyage_stops" t
  union all
  select 'voyages'::text as name, coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) as rows from public."voyages" t
), schemas as (
  select jsonb_build_object(
    'functions',(select coalesce(jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
      'def',pg_get_functiondef(p.oid),'acl',p.proacl::text) order by p.proname,p.oid),'[]') from pg_proc p
      where p.pronamespace='public'::regnamespace and p.prokind in ('f','p')),
    'columns',(select coalesce(jsonb_agg(jsonb_build_object('t',table_name,'c',column_name,'type',data_type,'udt',udt_name,
      'null',is_nullable,'default',column_default,'pos',ordinal_position) order by table_name,ordinal_position),'[]')
      from information_schema.columns where table_schema='public' and table_name in (select name from datasets)),
    'constraints',(select coalesce(jsonb_agg(jsonb_build_object('t',cl.relname,'name',con.conname,'def',pg_get_constraintdef(con.oid))),'[]')
      from pg_constraint con join pg_class cl on cl.oid=con.conrelid where cl.relnamespace='public'::regnamespace),
    'indexes',(select coalesce(jsonb_agg(jsonb_build_object('t',tablename,'def',indexdef)),'[]') from pg_indexes where schemaname='public'),
    'policies',(select coalesce(jsonb_agg(to_jsonb(policy)),'[]') from pg_policies policy where schemaname in ('public','storage','auth')),
    'triggers',(select coalesce(jsonb_agg(jsonb_build_object('t',trigger.tgrelid::regclass::text,'name',trigger.tgname,'def',pg_get_triggerdef(trigger.oid))),'[]')
      from pg_trigger trigger join pg_class cl on cl.oid=trigger.tgrelid
      where not trigger.tgisinternal and cl.relnamespace in ('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace)),
    'tableAcl',(select coalesce(jsonb_agg(jsonb_build_object('t',relname,'kind',relkind,'acl',relacl::text,'rls',relrowsecurity,'forceRls',relforcerowsecurity)),'[]')
      from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')),
    'sequences',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from pg_sequences s where schemaname='public'),
    'views',(select coalesce(jsonb_agg(to_jsonb(v)),'[]') from pg_views v where schemaname='public'),
    'types',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from pg_type t where typnamespace='public'::regnamespace and typtype in ('e','d')),
    'extensions',(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from pg_extension e)
  ) as document
)
select jsonb_build_object(
  'createdAt',now(),'project','rpfdfdmlnocpfvnvsmuk',
  'note','Logical application data and catalog snapshot. Storage binaries are copied through the Storage API.',
  'data',(select jsonb_object_agg(name,rows) from datasets),
  'counts',(select jsonb_object_agg(name,jsonb_array_length(rows)) from datasets),
  'missingPublicTables',(select coalesce(jsonb_agg(relname order by relname),'[]')
    from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')
    and relname not in (select name from datasets)),
  'auth',jsonb_build_object('users',(select coalesce(jsonb_agg(to_jsonb(u) - array['confirmation_token','recovery_token','reauthentication_token','email_change_token_new','email_change_token_current','phone_change_token']),'[]') from auth.users u),
    'identities',(select coalesce(jsonb_agg(to_jsonb(i)),'[]') from auth.identities i)),
  'storage',jsonb_build_object('buckets',(select coalesce(jsonb_agg(to_jsonb(b)),'[]') from storage.buckets b),
    'objects',(select coalesce(jsonb_agg(to_jsonb(o)),'[]') from storage.objects o)),
  'schema',(select document from schemas),
  'migrationLedger',case when to_regclass('supabase_migrations.schema_migrations') is null then null
    else coalesce((select payload::jsonb from xmltable('/table/row' passing query_to_xml(
      'select coalesce(jsonb_agg(to_jsonb(m) order by version), ''[]'')::text as payload from supabase_migrations.schema_migrations m',
      true,false,'') columns payload text path 'payload')),'[]'::jsonb) end
) as backup;
