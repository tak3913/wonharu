-- PHASE 3-A REVIEWED SQL. Do not apply to Supabase before explicit user approval.
-- Extends the 20261109 Seoul schema without deleting rows or replacing published data.
begin;

-- Fail rather than silently adapt a different live schema. Review preflight results first.
do $$
begin
  if to_regclass('public.venues') is null or to_regclass('public.events') is null
    or to_regclass('public.event_occurrences') is null
    or to_regclass('public.event_sources') is null
    or to_regclass('public.event_submissions') is null
    or to_regclass('public.ingestion_runs') is null
    or to_regclass('public.event_admins') is null then
    raise exception 'Initial Seoul event schema is missing; stop and review preflight';
  end if;
  if (select count(*) from pg_constraint
      where conrelid = 'public.venues'::regclass
        and conname in ('venues_address_check','venues_district_check','venues_check1')) <> 3 then
    raise exception 'Expected Seoul-only venue checks differ; stop and review preflight';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname = 'venues_address_check'
        and pg_get_constraintdef(oid) like '%address%서울%')
    or not exists (select 1 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname = 'venues_district_check'
        and pg_get_constraintdef(oid) like '%district%강남구%'
        and pg_get_constraintdef(oid) like '%중랑구%')
    or not exists (select 1 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname = 'venues_check1'
        and pg_get_constraintdef(oid) like '%address%서울%district%')
    or not exists (select 1 from pg_constraint
      where conrelid = 'public.venues'::regclass and conname = 'venues_check'
        and pg_get_constraintdef(oid) like '%latitude%longitude%') then
    raise exception 'Venue check definitions differ from reviewed Seoul schema';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'public.ingestion_runs'::regclass
        and conname = 'ingestion_runs_status_check') then
    raise exception 'Expected ingestion status check differs; stop and review preflight';
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'is_seoul_event_admin'
        and p.prosecdef) then
    raise exception 'Trusted admin function is missing or not security definer';
  end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname in
        ('venues','events','event_occurrences','event_sources','event_submissions','ingestion_runs','event_admins')
        and not c.relrowsecurity) then
    raise exception 'Expected RLS is disabled on an existing event table';
  end if;
  if not exists (select 1 from pg_policies
      where schemaname = 'public' and tablename = 'events'
        and policyname = 'events_read' and cmd = 'SELECT'
        and qual like '%publication_status%published%')
    or not exists (select 1 from pg_policies
      where schemaname = 'public' and tablename = 'venues'
        and policyname = 'venues_read' and cmd = 'SELECT') then
    raise exception 'Existing public read policies differ; stop and review';
  end if;
  if exists (select 1 from public.venues)
    or exists (select 1 from public.events)
    or exists (select 1 from public.event_occurrences)
    or exists (select 1 from public.event_sources)
    or exists (select 1 from public.event_submissions)
    or exists (select 1 from public.ingestion_runs) then
    raise exception 'Event data appeared after preflight; stop and reassess migration';
  end if;
end $$;

-- Keep existing district/address values; add official legal-dong administrative codes.
-- Codes are full 10-digit identifiers: province root plus city/county/district code.
alter table public.venues
  add column sido_code text,
  add column sido_name text,
  add column sigungu_code text,
  add column sigungu_name text,
  add column city_code text,
  add column city_name text,
  add column district_code text,
  add column district_name text,
  add column address_source text,
  add column region_status text not null default 'unverified';

alter table public.venues drop constraint venues_address_check;
alter table public.venues drop constraint venues_district_check;
alter table public.venues drop constraint venues_check1;
alter table public.venues alter column district drop not null;

alter table public.venues add constraint venues_region_status_check
  check (region_status in ('unverified','review_pending','verified'));
alter table public.venues add constraint venues_sido_code_check
  check (sido_code is null or sido_code in ('1100000000','4100000000','2800000000'));
alter table public.venues add constraint venues_sigungu_code_check
  check (sigungu_code is null or sigungu_code ~ '^[0-9]{10}$');
alter table public.venues add constraint venues_city_code_check
  check (city_code is null or city_code ~ '^[0-9]{10}$');
alter table public.venues add constraint venues_district_code_check
  check (district_code is null or district_code ~ '^[0-9]{10}$');
alter table public.venues add constraint venues_verified_region_check
  check (region_status <> 'verified' or (
    sido_code is not null and sido_name is not null and sigungu_code is not null
    and nullif(btrim(sigungu_name), '') is not null
    and nullif(btrim(address_source), '') is not null
    and nullif(btrim(address), '') is not null
    and left(sigungu_code, 2) = left(sido_code, 2)
    and (city_code is null or left(city_code, 2) = left(sido_code, 2))
    and (district_code is null or left(district_code, 2) = left(sido_code, 2))
    and (city_name is null or city_code is not null)
    and (district_name is null or district_code is not null)
    and (district_code is null or sigungu_code = district_code)
    and (district_code is not null or city_code is null or sigungu_code = city_code)
    and ((sido_code = '1100000000' and sido_name = '서울특별시')
      or (sido_code = '4100000000' and sido_name = '경기도')
      or (sido_code = '2800000000' and sido_name = '인천광역시'))
  ));
create index venues_region_idx on public.venues(sido_code, sigungu_code, region_status);

-- Stable facility identity is the KOPIS mt10id, never the facility name alone.
create table public.venue_sources (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete restrict,
  provider text not null check (length(btrim(provider)) > 0),
  external_id text not null check (length(btrim(external_id)) > 0),
  source_url text,
  last_collected_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);
create index venue_sources_venue_idx on public.venue_sources(venue_id);

-- Preserve a raw source snapshot separately from public/editorial event fields.
alter table public.event_sources
  add column source_snapshot jsonb,
  add column last_applied_snapshot jsonb,
  add column needs_review boolean not null default false;
alter table public.event_sources
  add constraint event_sources_snapshot_object_check
  check (source_snapshot is null or jsonb_typeof(source_snapshot) = 'object'),
  add constraint event_sources_applied_snapshot_object_check
  check (last_applied_snapshot is null or jsonb_typeof(last_applied_snapshot) = 'object');

alter table public.ingestion_runs
  add column target_start_date date,
  add column target_end_date date,
  add column unchanged_count integer not null default 0 check (unchanged_count >= 0),
  add column excluded_count integer not null default 0 check (excluded_count >= 0),
  add column failed_count integer not null default 0 check (failed_count >= 0),
  add constraint ingestion_runs_target_dates_check
    check (target_end_date is null or target_start_date is null or target_end_date >= target_start_date);
alter table public.ingestion_runs drop constraint ingestion_runs_status_check;
alter table public.ingestion_runs add constraint ingestion_runs_status_check
  check (status in ('running','success','partial','failed'));

-- A run may finish with failed or unverified items; keep item-level reasons.
create table public.ingestion_run_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.ingestion_runs(id) on delete cascade,
  provider text not null,
  external_id text,
  disposition text not null check (disposition in ('excluded','review_pending','failed')),
  reason_code text not null,
  reason_summary text,
  source_url text,
  created_at timestamptz not null default now()
);
create index ingestion_run_items_run_idx on public.ingestion_run_items(run_id, disposition);

-- New publication attempts require independently verified metropolitan location.
-- Existing published rows are untouched; this fires only on publication/venue changes.
create function public.require_verified_metropolitan_venue() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.publication_status = 'published' and not exists (
    select 1 from public.venues v where v.id = new.venue_id
      and v.region_status = 'verified' and v.location_status = 'verified'
      and v.sido_code in ('1100000000','4100000000','2800000000')
  ) then
    raise exception 'Published events require a verified metropolitan venue';
  end if;
  return new;
end;
$$;
create trigger events_verified_region_before_publish
  before insert or update of publication_status, venue_id on public.events
  for each row execute function public.require_verified_metropolitan_venue();
revoke all on function public.require_verified_metropolitan_venue() from public, anon, authenticated;

-- A venue already used by a published event cannot be downgraded in place.
create function public.keep_published_venue_verified() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.events e
      where e.venue_id = new.id and e.publication_status = 'published')
    and (new.region_status <> 'verified' or new.location_status <> 'verified'
      or new.sido_code not in ('1100000000','4100000000','2800000000')) then
    raise exception 'Archive the published event before downgrading its venue';
  end if;
  return new;
end;
$$;
create trigger venues_keep_published_verified
  before update of region_status, location_status, sido_code on public.venues
  for each row execute function public.keep_published_venue_verified();
revoke all on function public.keep_published_venue_verified() from public, anon, authenticated;

alter table public.venue_sources enable row level security;
alter table public.ingestion_run_items enable row level security;
revoke all on public.venue_sources, public.ingestion_run_items from anon, authenticated;
grant all on public.venue_sources, public.ingestion_run_items to service_role;
create policy venue_sources_admin_read on public.venue_sources for select to authenticated
  using ((select public.is_seoul_event_admin()));
create policy ingestion_run_items_admin_read on public.ingestion_run_items for select to authenticated
  using ((select public.is_seoul_event_admin()));
grant select on public.venue_sources, public.ingestion_run_items to authenticated;

commit;
