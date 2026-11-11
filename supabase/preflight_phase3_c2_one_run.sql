-- READ ONLY. Run this whole file once in the intended Supabase project's SQL Editor.
-- Use together with the nine all-true gates from preflight_phase3_c2.sql.
-- Expected: both rows show passed = true. Do not apply migrations otherwise.
with core_tables(table_name) as (
  values ('events'), ('event_occurrences'), ('venues'),
    ('event_sources'), ('event_submissions'), ('ingestion_runs')
), core_counts as (
  select table_name,
    case when to_regclass(format('public.%I', table_name)) is not null then
      ((xpath('//total/text()', query_to_xml(
        format('select count(*) as total from public.%I', table_name), false, true, ''
      )))[1])::text::bigint
    end as row_count
  from core_tables
), required(table_name, column_name) as (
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
), missing_columns as (
  select r.table_name, r.column_name
  from required r left join information_schema.columns c
    on c.table_schema = 'public' and c.table_name = r.table_name
      and c.column_name = r.column_name
  where c.column_name is null
)
select 'six_core_tables_empty' as check_name,
  count(*) = 6 and bool_and(row_count is not null and row_count = 0) as passed,
  string_agg(table_name || '=' || coalesce(row_count::text, 'MISSING'), ', ' order by table_name) as detail
from core_counts
union all
select 'required_columns_present', count(*) = 0,
  coalesce(string_agg(table_name || '.' || column_name, ', ' order by table_name, column_name), 'none')
from missing_columns;
