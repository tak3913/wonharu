-- READ ONLY. Run in the Supabase SQL Editor for the target project before approval.
-- Share result grids, not credentials or row contents.

-- 1. Actual table existence and exact counts (SQL Editor owner privileges required).
with names(table_name) as (
  values ('events'), ('event_occurrences'), ('venues'), ('event_sources'),
    ('event_submissions'), ('ingestion_runs'), ('event_admins'),
    ('venue_sources'), ('ingestion_run_items')
), relations as (
  select table_name, to_regclass(format('public.%I', table_name)) as relation
  from names
)
select table_name, relation is not null as exists_in_public,
  case when relation is not null then
    ((xpath('//total/text()', query_to_xml(
      format('select count(*) as total from public.%I', table_name), false, true, ''
    )))[1])::text::bigint
  end as exact_row_count
from relations order by table_name;

-- 2. Current columns and defaults.
select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name in
  ('events','event_occurrences','venues','event_sources','event_submissions','ingestion_runs')
order by table_name, ordinal_position;

-- 3. Constraints, indexes and foreign keys (definitions show all three).
select t.relname as table_name, c.conname as constraint_name, c.contype as type,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public' and t.relname in
  ('events','event_occurrences','venues','event_sources','event_submissions','ingestion_runs')
order by t.relname, c.conname;

select tablename, indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename in
  ('events','event_occurrences','venues','event_sources','event_submissions','ingestion_runs')
order by tablename, indexname;

-- 4. RLS and policies. Confirm existing public visibility before changing any behavior.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('events','event_occurrences','venues','event_sources','event_submissions','ingestion_runs','event_admins')
order by c.relname;

select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' and tablename in
  ('events','event_occurrences','venues','event_sources','event_submissions','ingestion_runs','event_admins')
order by tablename, policyname;

-- 5. Data distribution. These queries assume the initial migration's columns exist.
select publication_status, count(*) as events from public.events
group by publication_status order by publication_status;
select location_status, count(*) as venues from public.venues
group by location_status order by location_status;
select provider, count(*) as sources from public.event_sources
group by provider order by provider;
select status, count(*) as runs from public.ingestion_runs
group by status order by status;
select count(*) as legacy_venue_addresses_outside_seoul
from public.venues where address !~ '^서울(특별시)?[[:space:]]';
