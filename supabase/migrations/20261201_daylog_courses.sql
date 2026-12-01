begin;

create table public.regions (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(btrim(name)) > 0),
  kind text not null check (kind in ('province', 'city', 'district', 'neighborhood')),
  parent_id text references public.regions(id),
  administrative_code text unique check (administrative_code ~ '^[0-9]{10}$'),
  check (parent_id is distinct from id),
  check (kind <> 'neighborhood' or parent_id is not null)
);
create index daylog_regions_parent on public.regions(parent_id);

create table public.places (
  id uuid primary key default gen_random_uuid(),
  region_id text not null references public.regions(id),
  venue_id uuid references public.venues(id) on delete set null,
  name text not null check (length(btrim(name)) > 0),
  kind text not null check (length(btrim(kind)) > 0),
  address text,
  image_url text,
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  coordinates_verified_at timestamptz,
  check ((latitude is null) = (longitude is null)),
  check (coordinates_verified_at is null or latitude is not null)
);
create index daylog_places_region on public.places(region_id);
create index daylog_places_venue on public.places(venue_id) where venue_id is not null;

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 96),
  region_id text not null references public.regions(id),
  author_id uuid references auth.users(id) on delete set null,
  author_display_name text not null check (length(btrim(author_display_name)) > 0),
  title text not null check (length(btrim(title)) > 0),
  description text not null check (length(btrim(description)) > 0),
  image_url text,
  duration_minutes smallint check (duration_minutes > 0),
  verified_distance_meters integer check (verified_distance_meters > 0),
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index daylog_courses_region on public.courses(region_id);
create index daylog_courses_published on public.courses(published_at desc) where published_at is not null;

create table public.course_stops (
  course_id uuid not null references public.courses(id) on delete cascade,
  position smallint not null check (position > 0),
  place_id uuid not null references public.places(id),
  visit_time time,
  stay_minutes smallint check (stay_minutes > 0),
  recommendation text not null default '',
  primary key (course_id, position)
);
create index daylog_stops_place on public.course_stops(place_id);

create table public.course_categories (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null unique
);
create table public.course_category_links (
  course_id uuid not null references public.courses(id) on delete cascade,
  category_id text not null references public.course_categories(id),
  primary key (course_id, category_id)
);
create index daylog_category_links_category on public.course_category_links(category_id);

create table public.course_likes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index daylog_likes_course on public.course_likes(course_id);

create table public.course_bookmarks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, course_id)
);
create index daylog_bookmarks_course on public.course_bookmarks(course_id);

alter table public.regions enable row level security;
alter table public.places enable row level security;
alter table public.courses enable row level security;
alter table public.course_stops enable row level security;
alter table public.course_categories enable row level security;
alter table public.course_category_links enable row level security;
alter table public.course_likes enable row level security;
alter table public.course_bookmarks enable row level security;

create policy daylog_regions_read on public.regions for select to anon, authenticated using (true);
create policy daylog_categories_read on public.course_categories for select to anon, authenticated using (true);
create policy daylog_courses_read on public.courses for select to anon, authenticated using (published_at <= now());
create policy daylog_stops_read on public.course_stops for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.published_at <= now()));
create policy daylog_category_links_read on public.course_category_links for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.published_at <= now()));
create policy daylog_places_read on public.places for select to anon, authenticated
  using (exists (select 1 from public.course_stops s where s.place_id = places.id));

create policy daylog_likes_read on public.course_likes for select to authenticated using ((select auth.uid()) = user_id);
create policy daylog_likes_delete on public.course_likes for delete to authenticated using ((select auth.uid()) = user_id);
create policy daylog_likes_create on public.course_likes for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.courses c where c.id = course_id and c.published_at <= now()));

create policy daylog_bookmarks_read on public.course_bookmarks for select to authenticated using ((select auth.uid()) = user_id);
create policy daylog_bookmarks_delete on public.course_bookmarks for delete to authenticated using ((select auth.uid()) = user_id);
create policy daylog_bookmarks_create on public.course_bookmarks for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.courses c where c.id = course_id and c.published_at <= now()));

revoke all on table public.regions, public.places, public.courses, public.course_stops, public.course_categories,
  public.course_category_links, public.course_likes, public.course_bookmarks from public, anon, authenticated;
grant select on public.regions, public.places, public.course_stops, public.course_categories, public.course_category_links to anon, authenticated;
-- Public readers get the author display name. The account ID stays private.
grant select (id, slug, region_id, author_display_name, title, description, image_url, duration_minutes,
  verified_distance_meters, featured, created_at, published_at) on public.courses to anon, authenticated;
grant select, insert, delete on public.course_likes, public.course_bookmarks to authenticated;
grant all on public.regions, public.places, public.courses, public.course_stops, public.course_categories,
  public.course_category_links, public.course_likes, public.course_bookmarks to service_role;

insert into public.regions (id, name, kind, parent_id, administrative_code) values
  ('1100000000', '서울', 'city', null, '1100000000');
insert into public.regions (id, name, kind, parent_id, administrative_code) values
  ('1111000000', '종로구', 'district', '1100000000', '1111000000'),
  ('1114000000', '중구', 'district', '1100000000', '1114000000'),
  ('1117000000', '용산구', 'district', '1100000000', '1117000000'),
  ('1120000000', '성동구', 'district', '1100000000', '1120000000'),
  ('1121500000', '광진구', 'district', '1100000000', '1121500000'),
  ('1123000000', '동대문구', 'district', '1100000000', '1123000000'),
  ('1126000000', '중랑구', 'district', '1100000000', '1126000000'),
  ('1129000000', '성북구', 'district', '1100000000', '1129000000'),
  ('1130500000', '강북구', 'district', '1100000000', '1130500000'),
  ('1132000000', '도봉구', 'district', '1100000000', '1132000000'),
  ('1135000000', '노원구', 'district', '1100000000', '1135000000'),
  ('1138000000', '은평구', 'district', '1100000000', '1138000000'),
  ('1141000000', '서대문구', 'district', '1100000000', '1141000000'),
  ('1144000000', '마포구', 'district', '1100000000', '1144000000'),
  ('1147000000', '양천구', 'district', '1100000000', '1147000000'),
  ('1150000000', '강서구', 'district', '1100000000', '1150000000'),
  ('1153000000', '구로구', 'district', '1100000000', '1153000000'),
  ('1154500000', '금천구', 'district', '1100000000', '1154500000'),
  ('1156000000', '영등포구', 'district', '1100000000', '1156000000'),
  ('1159000000', '동작구', 'district', '1100000000', '1159000000'),
  ('1162000000', '관악구', 'district', '1100000000', '1162000000'),
  ('1165000000', '서초구', 'district', '1100000000', '1165000000'),
  ('1168000000', '강남구', 'district', '1100000000', '1168000000'),
  ('1171000000', '송파구', 'district', '1100000000', '1171000000'),
  ('1174000000', '강동구', 'district', '1100000000', '1174000000');

insert into public.regions (id, name, kind, parent_id, administrative_code) values
  ('seongsu', '성수', 'neighborhood', '1120000000', null),
  ('hongdae', '홍대', 'neighborhood', '1144000000', null),
  ('yeonnam', '연남동', 'neighborhood', '1144000000', null),
  ('ikseon', '익선동', 'neighborhood', '1111000000', null),
  ('bukchon', '북촌', 'neighborhood', '1111000000', null),
  ('jamsil', '잠실', 'neighborhood', '1171000000', null),
  ('yeouido', '여의도', 'neighborhood', '1156000000', null),
  ('gangnam', '강남', 'neighborhood', '1168000000', null),
  ('sinsa', '신사', 'neighborhood', '1168000000', null),
  ('hyehwa', '혜화', 'neighborhood', '1111000000', null),
  ('itaewon', '이태원', 'neighborhood', '1117000000', null),
  ('hannam', '한남동', 'neighborhood', '1117000000', null),
  ('mangwon', '망원동', 'neighborhood', '1144000000', null),
  ('hapjeong', '합정', 'neighborhood', '1144000000', null);

insert into public.course_categories (id, name) values
  ('date', '데이트'),
  ('solo', '혼놀'),
  ('friends', '친구'),
  ('fandom', '덕질'),
  ('dog', '반려견'),
  ('family', '가족');

commit;
