-- REVIEW ONLY. Do not run until the read-only preflight and migration approval are complete.
-- Additive migration: no legacy shows, schedules, reviews, or existing data are altered.
begin;

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  address text not null check (address ~ '^서울(특별시)?[[:space:]]'),
  district text not null check (district in (
    '강남구','강동구','강북구','강서구','관악구','광진구','구로구','금천구','노원구',
    '도봉구','동대문구','동작구','마포구','서대문구','서초구','성동구','성북구',
    '송파구','양천구','영등포구','용산구','은평구','종로구','중구','중랑구'
  )),
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  location_status text not null default 'unverified'
    check (location_status in ('unverified','verified')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null)),
  check (address ~ ('^서울(특별시)?[[:space:]]+' || district || '([[:space:]]|$)'))
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  category text not null check (category in ('festival','flea_market','street_performance','indoor_performance')),
  description text,
  publication_status text not null default 'draft'
    check (publication_status in ('draft','published','archived')),
  operation_status text not null default 'unknown'
    check (operation_status in ('unknown','scheduled','changed','cancelled','completed')),
  poster_url text,
  venue_id uuid references public.venues(id) on delete restrict,
  start_date date,
  end_date date,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  check (publication_status <> 'published' or venue_id is not null)
);

create table public.event_occurrences (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  occurrence_date date not null, -- calendar date in Asia/Seoul
  starts_at timestamptz,
  ends_at timestamptz,
  time_unconfirmed boolean not null default false,
  status text not null default 'scheduled'
    check (status in ('scheduled','changed','cancelled','completed')),
  last_schedule_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (time_unconfirmed and starts_at is null and ends_at is null)
    or (not time_unconfirmed and starts_at is not null and (ends_at is null or ends_at >= starts_at))
  ),
  check (starts_at is null or occurrence_date = (starts_at at time zone 'Asia/Seoul')::date)
);

create table public.event_sources (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  provider text not null check (length(btrim(provider)) > 0),
  external_id text not null check (length(btrim(external_id)) > 0),
  source_url text,
  last_collected_at timestamptz not null,
  last_verified_at timestamptz,
  payload_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, external_id)
);

create table public.event_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now()
);

create table public.event_submissions (
  id uuid primary key default gen_random_uuid(),
  submission_type text not null check (submission_type in ('create','change','cancel')),
  event_id uuid references public.events(id) on delete set null,
  event_data jsonb not null check (jsonb_typeof(event_data) = 'object'),
  review_status text not null default 'pending'
    check (review_status in ('pending','approved','rejected')),
  submitted_by uuid not null references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((review_status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (review_status <> 'pending' and reviewed_by is not null and reviewed_at is not null))
);

create table public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (length(btrim(provider)) > 0),
  status text not null default 'running' check (status in ('running','success','failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_count integer not null default 0 check (created_count >= 0),
  updated_count integer not null default 0 check (updated_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  error_summary text,
  check ((status = 'running' and finished_at is null)
    or (status <> 'running' and finished_at is not null and finished_at >= started_at))
);

create index events_category_publication_idx on public.events(category, publication_status);
create index events_venue_idx on public.events(venue_id);
create index venues_district_idx on public.venues(district);
create index event_occurrences_date_idx on public.event_occurrences(occurrence_date, status);
create index event_occurrences_event_idx on public.event_occurrences(event_id);
create unique index event_occurrences_timed_unique on public.event_occurrences(event_id, starts_at)
  where starts_at is not null;
create unique index event_occurrences_date_tbd_unique on public.event_occurrences(event_id, occurrence_date)
  where time_unconfirmed;
create index event_sources_event_idx on public.event_sources(event_id);
create index event_submissions_review_idx on public.event_submissions(review_status, created_at);
create index event_submissions_user_idx on public.event_submissions(submitted_by, created_at);
create index ingestion_runs_provider_started_idx on public.ingestion_runs(provider, started_at desc);

create function public.set_seoul_event_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger venues_updated_at before update on public.venues
  for each row execute function public.set_seoul_event_updated_at();
create trigger events_updated_at before update on public.events
  for each row execute function public.set_seoul_event_updated_at();
create trigger occurrences_updated_at before update on public.event_occurrences
  for each row execute function public.set_seoul_event_updated_at();
create trigger sources_updated_at before update on public.event_sources
  for each row execute function public.set_seoul_event_updated_at();
create trigger submissions_updated_at before update on public.event_submissions
  for each row execute function public.set_seoul_event_updated_at();

-- Only a privileged SQL Editor operator can bootstrap event_admins. Clients get no table grants.
create function public.is_seoul_event_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.event_admins where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_seoul_event_admin() from public, anon, authenticated;
grant execute on function public.is_seoul_event_admin() to anon, authenticated;
revoke all on function public.set_seoul_event_updated_at() from public, anon, authenticated;

alter table public.venues enable row level security;
alter table public.events enable row level security;
alter table public.event_occurrences enable row level security;
alter table public.event_sources enable row level security;
alter table public.event_submissions enable row level security;
alter table public.ingestion_runs enable row level security;
alter table public.event_admins enable row level security;

revoke all on public.venues, public.events, public.event_occurrences,
  public.event_sources, public.event_submissions, public.ingestion_runs,
  public.event_admins from anon, authenticated;
grant select on public.events, public.venues, public.event_occurrences to anon;
grant select, insert, update, delete on public.events, public.venues, public.event_occurrences,
  public.event_sources to authenticated;
grant select, insert, update on public.event_submissions to authenticated;
grant select on public.ingestion_runs to authenticated;
grant all on public.venues, public.events, public.event_occurrences, public.event_sources,
  public.event_submissions, public.ingestion_runs, public.event_admins to service_role;

create policy events_read on public.events for select to anon, authenticated
  using (publication_status = 'published' or (select public.is_seoul_event_admin()));
create policy events_admin_insert on public.events for insert to authenticated
  with check ((select public.is_seoul_event_admin()));
create policy events_admin_update on public.events for update to authenticated
  using ((select public.is_seoul_event_admin())) with check ((select public.is_seoul_event_admin()));
create policy events_admin_delete on public.events for delete to authenticated
  using ((select public.is_seoul_event_admin()));

create policy venues_read on public.venues for select to anon, authenticated
  using ((select public.is_seoul_event_admin()) or exists (
    select 1 from public.events e where e.venue_id = venues.id and e.publication_status = 'published'
  ));
create policy venues_admin_insert on public.venues for insert to authenticated
  with check ((select public.is_seoul_event_admin()));
create policy venues_admin_update on public.venues for update to authenticated
  using ((select public.is_seoul_event_admin())) with check ((select public.is_seoul_event_admin()));
create policy venues_admin_delete on public.venues for delete to authenticated
  using ((select public.is_seoul_event_admin()));

create policy occurrences_read on public.event_occurrences for select to anon, authenticated
  using ((select public.is_seoul_event_admin()) or exists (
    select 1 from public.events e where e.id = event_occurrences.event_id and e.publication_status = 'published'
  ));
create policy occurrences_admin_insert on public.event_occurrences for insert to authenticated
  with check ((select public.is_seoul_event_admin()));
create policy occurrences_admin_update on public.event_occurrences for update to authenticated
  using ((select public.is_seoul_event_admin())) with check ((select public.is_seoul_event_admin()));
create policy occurrences_admin_delete on public.event_occurrences for delete to authenticated
  using ((select public.is_seoul_event_admin()));

create policy sources_admin_read on public.event_sources for select to authenticated
  using ((select public.is_seoul_event_admin()));
create policy sources_admin_insert on public.event_sources for insert to authenticated
  with check ((select public.is_seoul_event_admin()));
create policy sources_admin_update on public.event_sources for update to authenticated
  using ((select public.is_seoul_event_admin())) with check ((select public.is_seoul_event_admin()));
create policy sources_admin_delete on public.event_sources for delete to authenticated
  using ((select public.is_seoul_event_admin()));

create policy submissions_read on public.event_submissions for select to authenticated
  using (submitted_by = (select auth.uid()) or (select public.is_seoul_event_admin()));
create policy submissions_create on public.event_submissions for insert to authenticated
  with check (submitted_by = (select auth.uid()) and review_status = 'pending'
    and reviewed_by is null and reviewed_at is null);
create policy submissions_admin_update on public.event_submissions for update to authenticated
  using ((select public.is_seoul_event_admin())) with check ((select public.is_seoul_event_admin()));
create policy ingestion_runs_admin_read on public.ingestion_runs for select to authenticated
  using ((select public.is_seoul_event_admin()));

commit;
