-- READ ONLY. Run in the same Supabase project targeted for the migration.
-- A prior "Success. No rows returned" message does not establish table absence.
-- Return these result grids before approving or applying 20261109_seoul_events.sql.

-- 1. Exact existence and row counts for legacy and target names.
with names(table_name) as (
  values ('shows'), ('schedules'), ('reviews'),
    ('events'), ('event_occurrences'), ('venues'), ('event_sources'),
    ('event_submissions'), ('ingestion_runs'), ('event_admins')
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
from relations
order by table_name;

-- 2. Existing legacy columns, constraints and foreign keys.
select c.table_name, c.ordinal_position, c.column_name, c.data_type,
  c.is_nullable, c.column_default
from information_schema.columns c
where c.table_schema = 'public' and c.table_name in ('shows','schedules','reviews')
order by c.table_name, c.ordinal_position;

select t.relname as table_name, con.conname as constraint_name,
  pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class t on t.oid = con.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public' and t.relname in ('shows','schedules','reviews')
order by t.relname, con.conname;

-- 3. Legacy RLS status and policy names (no user data or keys).
select c.relname as table_name, c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('shows','schedules','reviews')
order by c.relname;

select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in ('shows','schedules','reviews')
order by tablename, policyname;

-- 4. Check migration helper names; a collision must be reviewed, never overwritten.
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('is_seoul_event_admin','set_seoul_event_updated_at')
order by p.proname;
