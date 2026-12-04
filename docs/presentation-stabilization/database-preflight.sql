-- Run in Supabase SQL Editor. This transaction can only read.
begin read only;

select to_regclass('supabase_migrations.schema_migrations') as migration_ledger;
-- If the ledger exists, separately read:
-- select version, name from supabase_migrations.schema_migrations
--   where version between '20261201' and '20261209' order by version;

select n.nspname as schema_name, c.relname as relation_name, c.relrowsecurity as rls
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in (
  'courses','course_versions','course_stops','explorer_profiles','voyages','voyage_stops',
  'voyage_photos','voyage_journals','daylog_account_flags','daylog_settings','daylog_course_ratings'
)
order by c.relname;

select table_name, column_name, column_default
from information_schema.columns
where table_schema='public' and (
  (table_name='voyages' and column_name in ('course_revision','visit_policy'))
  or (table_name='explorer_profiles' and column_name='onboarded_at')
  or (table_name='daylog_course_ratings' and column_name='score')
)
order by table_name,column_name;

select p.oid::regprocedure as signature, p.prosecdef as security_definer,
  has_function_privilege('anon',p.oid,'execute') as anon_execute,
  has_function_privilege('authenticated',p.oid,'execute') as member_execute,
  has_function_privilege('service_role',p.oid,'execute') as service_execute,
  md5(pg_get_functiondef(p.oid)) as definition_hash
from pg_proc p join pg_namespace n on p.pronamespace=n.oid
where n.nspname='public' and p.proname in (
  'daylog_public_courses','daylog_owner_courses','daylog_course_content','daylog_course_content_base',
  'daylog_save_course','daylog_save_course_base','daylog_admin_overview','daylog_member_state',
  'daylog_voyage_start','daylog_voyage_detail','daylog_visit_save','daylog_voyage_status',
  'daylog_voyage_gps_enabled','daylog_sync_voyage_photo_visit',
  'daylog_voyage_photo_reserve','daylog_voyage_photo_reserve_deduplicated','daylog_voyage_photo_ready',
  'daylog_public_journal','daylog_course_story_journals','daylog_course_story_rate'
)
order by p.proname,p.oid;

select id, public, file_size_limit, allowed_mime_types from storage.buckets
where id in ('daylog-course-images','daylog-voyage-photos','daylog-explorer-avatars') order by id;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where
  (schemaname='storage' and tablename='objects')
  or (schemaname='public' and tablename in ('courses','course_versions','explorer_profiles','voyages',
    'voyage_stops','voyage_photos','voyage_journals','daylog_course_ratings'))
order by schemaname,tablename,policyname;

rollback;
