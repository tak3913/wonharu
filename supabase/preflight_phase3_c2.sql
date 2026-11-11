-- READ ONLY. Run in the intended Supabase project's SQL Editor before either migration.
-- Stop if a required table/column/constraint/policy differs, any core table has
-- unexpected rows, or the ingestion function already exists.
-- Share result grids only; no credentials or row contents are needed.

-- 1. Table existence and exact row counts. The six core tables were last
-- reported empty; verify again instead of relying on that earlier result.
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

-- 2. CHECK/UNIQUE definitions needed by the two migrations and RPC.
select t.relname as table_name, c.conname as constraint_name, c.contype,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public' and (
  (t.relname = 'events' and c.conname in
    ('events_category_check','events_publication_status_check','events_performance_form_check'))
  or (t.relname = 'venues' and c.conname in
    ('venues_verified_region_check','venues_region_status_check'))
  or (t.relname in ('event_sources','venue_sources') and c.contype = 'u')
  or (t.relname = 'ingestion_runs' and c.conname = 'ingestion_runs_status_check')
)
order by t.relname, c.conname;

-- 3. RLS status and public read policy definitions.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in
  ('events','event_occurrences','venues','event_sources','event_submissions',
   'ingestion_runs','event_admins','venue_sources','ingestion_run_items')
order by c.relname;

select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in
  ('events','event_occurrences','venues')
  and policyname in ('events_read','venues_read','occurrences_read')
order by tablename, policyname;

-- 4. Expected result: zero rows, including overloads of this function name.
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef, p.proconfig
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event';

-- 5. Expected result: zero rows. These are columns referenced by the RPC.
with required(table_name, column_name) as (
  values
    ('events','id'),('events','title'),('events','category'),('events','description'),
    ('events','publication_status'),('events','operation_status'),('events','poster_url'),
    ('events','venue_id'),('events','start_date'),('events','end_date'),('events','details'),
    ('venues','id'),('venues','name'),('venues','address'),('venues','district'),
    ('venues','latitude'),('venues','longitude'),('venues','location_status'),
    ('venues','sido_code'),('venues','sido_name'),('venues','sigungu_code'),
    ('venues','sigungu_name'),('venues','city_code'),('venues','city_name'),
    ('venues','district_code'),('venues','district_name'),('venues','address_source'),
    ('venues','region_status'),
    ('event_sources','id'),('event_sources','event_id'),('event_sources','provider'),
    ('event_sources','external_id'),('event_sources','source_snapshot'),
    ('event_sources','last_applied_snapshot'),('event_sources','needs_review'),
    ('event_sources','last_collected_at'),('event_sources','last_verified_at'),
    ('venue_sources','venue_id'),('venue_sources','provider'),
    ('venue_sources','external_id'),('venue_sources','source_url'),
    ('venue_sources','last_collected_at'),
    ('ingestion_runs','id'),('ingestion_runs','provider'),('ingestion_runs','status')
)
select r.table_name, r.column_name as missing_column
from required r left join information_schema.columns c
  on c.table_schema = 'public' and c.table_name = r.table_name
    and c.column_name = r.column_name
where c.column_name is null
order by r.table_name, r.column_name;

-- 6. Compact gates. All should be true. The row-count grid above must also
-- show the six core tables at their expected counts before applying SQL.
select 'all_nine_tables_exist' as check_name,
  (select count(*) = 9 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and c.relname in
      ('events','event_occurrences','venues','event_sources','event_submissions',
       'ingestion_runs','event_admins','venue_sources','ingestion_run_items')) as passed
union all
select 'all_nine_tables_rls_enabled',
  (select count(*) = 9 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relrowsecurity and c.relname in
      ('events','event_occurrences','venues','event_sources','event_submissions',
       'ingestion_runs','event_admins','venue_sources','ingestion_run_items'))
union all
select 'legacy_category_check_present',
  exists (select 1 from pg_constraint c where c.conrelid = 'public.events'::regclass
    and c.conname = 'events_category_check' and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%festival%'
    and pg_get_constraintdef(c.oid) like '%flea_market%'
    and pg_get_constraintdef(c.oid) like '%street_performance%'
    and pg_get_constraintdef(c.oid) like '%indoor_performance%'
    and pg_get_constraintdef(c.oid) not like '%''performance''%')
union all
select 'performance_form_check_absent',
  not exists (select 1 from pg_constraint c where c.conrelid = 'public.events'::regclass
    and c.conname = 'events_performance_form_check')
union all
select 'public_read_policies_present',
  (select count(*) = 3 from pg_policies where schemaname = 'public'
    and (tablename,policyname) in
      (('events','events_read'),('venues','venues_read'),
       ('event_occurrences','occurrences_read')))
union all
select 'events_read_requires_published',
  exists (select 1 from pg_policies where schemaname = 'public'
    and tablename = 'events' and policyname = 'events_read' and cmd = 'SELECT'
    and qual like '%publication_status%published%')
union all
select 'kopis_ingestion_function_absent',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event')
union all
select 'provider_unique_constraints_present',
  (select count(distinct t.relname) = 2 from pg_constraint c
    join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and t.relname in ('event_sources','venue_sources')
      and c.contype = 'u' and pg_get_constraintdef(c.oid) like '%provider%external_id%')
union all
select 'metropolitan_checks_present',
  (select count(*) = 5 from pg_constraint c join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and (t.relname,c.conname) in
      (('venues','venues_verified_region_check'),('venues','venues_region_status_check'),
       ('event_sources','event_sources_snapshot_object_check'),
       ('event_sources','event_sources_applied_snapshot_object_check'),
       ('ingestion_runs','ingestion_runs_status_check')));
