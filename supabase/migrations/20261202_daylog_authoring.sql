begin;

alter table public.courses
  add column status text not null default 'draft' check (status in ('draft','published','private','archived')),
  add column revision integer not null default 0,
  add column live_revision integer,
  add column draft_revision integer,
  add column draft_data jsonb,
  add column audience text not null default '',
  add column cost integer,
  add column tags text[] not null default '{}';
update public.courses set status = 'published' where published_at is not null;
alter table public.course_stops
  add column cost integer,
  add column reservation boolean not null default false,
  add column reference_url text,
  add column source_ref text;
alter table public.places add column course_owned boolean not null default false;

create table public.course_images (
  course_id uuid not null references public.courses(id) on delete cascade,
  position smallint not null check (position between 0 and 6),
  object_path text not null unique,
  primary key (course_id, position)
);
create table public.course_stop_images (
  course_id uuid not null,
  stop_position smallint not null,
  position smallint not null check (position between 1 and 3),
  object_path text not null unique,
  primary key (course_id, stop_position, position),
  foreign key (course_id, stop_position) references public.course_stops on delete cascade
);
create table public.course_versions (
  course_id uuid not null references public.courses(id) on delete restrict,
  revision integer not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  primary key (course_id, revision)
);
create table public.scheduled_courses (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  schedule_date date not null,
  snapshot jsonb not null,
  primary key (user_id, course_id, schedule_date)
);
create index daylog_schedules_date on public.scheduled_courses(user_id, schedule_date);
create index daylog_catalog_recent on public.courses(published_at desc, id) where status = 'published';
create index daylog_owner on public.courses(author_id, status, id);

alter table public.course_images enable row level security;
alter table public.course_stop_images enable row level security;
alter table public.course_versions enable row level security;
alter table public.scheduled_courses enable row level security;
revoke all on public.course_images, public.course_stop_images, public.course_versions, public.scheduled_courses from public, anon, authenticated;
grant select, delete on public.scheduled_courses to authenticated;
create policy own_course_schedule on public.scheduled_courses for select to authenticated using (user_id = (select auth.uid()));
create policy delete_course_schedule on public.scheduled_courses for delete to authenticated using (user_id = (select auth.uid()));
drop policy daylog_courses_read on public.courses;
create policy daylog_courses_read on public.courses for select to anon, authenticated using (
  (status = 'published' and published_at <= now()) or author_id = (select auth.uid())
);
drop policy daylog_stops_read on public.course_stops;
create policy daylog_stops_read on public.course_stops for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
drop policy daylog_category_links_read on public.course_category_links;
create policy daylog_category_links_read on public.course_category_links for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
drop policy daylog_likes_create on public.course_likes;
drop policy daylog_bookmarks_create on public.course_bookmarks;
revoke insert on public.course_likes, public.course_bookmarks from authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('daylog-course-images', 'daylog-course-images', false, 2097152, array['image/webp']);

create function public.daylog_public_image_path(p_course uuid, p_file text) returns text
language sql stable security definer set search_path = '' as $$
  select i.object_path from (
    select object_path from public.course_images where course_id = p_course
    union all select object_path from public.course_stop_images where course_id = p_course
  ) i join public.courses c on c.id = p_course
  where c.status = 'published' and c.published_at <= now()
    and split_part(i.object_path, '/', 3) = p_file;
$$;
create function public.daylog_image_deletable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid())::text = split_part(p_path, '/', 1)
    and not exists (select 1 from public.course_images where object_path = p_path)
    and not exists (select 1 from public.course_stop_images where object_path = p_path)
    and not exists (select 1 from public.courses c where c.id::text = split_part(p_path, '/', 2)
      and c.author_id = (select auth.uid()) and c.draft_data @? ('$.** ? (@ == ' || to_jsonb(p_path)::text || ')')::jsonpath);
$$;
revoke all on function public.daylog_public_image_path(uuid,text), public.daylog_image_deletable(text) from public, anon, authenticated;
grant execute on function public.daylog_public_image_path(uuid,text) to service_role;
grant execute on function public.daylog_image_deletable(text) to authenticated;
create policy daylog_images_read on storage.objects for select to authenticated using (
  bucket_id = 'daylog-course-images' and split_part(name, '/', 1) = (select auth.uid())::text
);
create policy daylog_images_add on storage.objects for insert to authenticated with check (
  bucket_id = 'daylog-course-images' and split_part(name, '/', 1) = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
);
create policy daylog_images_remove on storage.objects for delete to authenticated using (
  bucket_id = 'daylog-course-images' and public.daylog_image_deletable(name)
);

-- Shared reader for catalog, owner tools, and publication snapshots. Authorization is checked by each entry point.
create function public.daylog_course_content(p_id uuid, p_public boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'slug', c.slug, 'title', c.title, 'description', c.description,
    'region', c.region_id, 'author', c.author_display_name, 'audience', c.audience, 'cost', c.cost,
    'tags', c.tags, 'duration', c.duration_minutes, 'liveRevision', c.live_revision, 'distanceMeters', c.verified_distance_meters,
    'publishedAt', c.published_at, 'cover', coalesce((select case when p_public then split_part(object_path, '/', 3) else object_path end from public.course_images where course_id = c.id and position = 0), ''),
    'legacyImage', c.image_url,
    'images', coalesce((select jsonb_agg(case when p_public then split_part(object_path, '/', 3) else object_path end order by position) from public.course_images where course_id = c.id and position > 0), '[]'),
    'themes', coalesce((select jsonb_agg(category_id order by category_id) from public.course_category_links where course_id = c.id), '[]'),
    'stops', coalesce((select jsonb_agg(jsonb_build_object(
      'name', p.name, 'kind', p.kind, 'address', p.address, 'latitude', p.latitude, 'longitude', p.longitude,
      'cost', s.cost, 'reservation', s.reservation, 'link', s.reference_url, 'sourceRef', s.source_ref,
      'visitTime', to_char(s.visit_time, 'HH24:MI'), 'stayMinutes', s.stay_minutes, 'note', s.recommendation,
      'legacyImage', p.image_url, 'images', coalesce((select jsonb_agg(case when p_public then split_part(i.object_path, '/', 3) else i.object_path end order by i.position)
        from public.course_stop_images i where i.course_id = c.id and i.stop_position = s.position), '[]')
    ) order by s.position) from public.course_stops s join public.places p on p.id = s.place_id where s.course_id = c.id), '[]')
  ) from public.courses c where c.id = p_id;
$$;

update public.courses set live_revision = 0 where status = 'published';
insert into public.course_versions (course_id, revision, snapshot)
select id, 0, public.daylog_course_content(id) from public.courses where status = 'published';

create function public.daylog_public_courses(p_slug text default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_course_content(c.id, true) || jsonb_build_object(
    'likes', (select count(*) from public.course_likes where course_id = c.id),
    'bookmarks', (select count(*) from public.course_bookmarks where course_id = c.id)
  )
  from public.courses c
  where c.status = 'published' and c.published_at <= now() and (p_slug is null or c.slug = p_slug)
  order by c.published_at desc, c.id;
$$;

create function public.daylog_owner_courses(p_id uuid default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'slug', c.slug, 'status', c.status, 'revision', c.revision,
      'liveRevision', c.live_revision, 'draftRevision', c.draft_revision, 'author', c.author_display_name,
      'title', coalesce(nullif(c.draft_data->>'title', ''), nullif(c.title, ''), '제목 없는 코스'),
      'data', case when p_id is not null then coalesce(c.draft_data, public.daylog_course_content(c.id)) end)
  from public.courses c where c.author_id = (select auth.uid()) and (p_id is null or c.id = p_id)
  order by c.created_at desc, c.id;
$$;

create function public.daylog_save_course(p_id uuid, p_revision integer, p_data jsonb, p_publish boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c public.courses%rowtype;
  stop jsonb;
  place uuid;
  ordinal integer := 0;
  bad_images boolean;
  duplicates boolean;
  total_stay integer;
begin
  if uid is null then raise exception 'login required' using errcode = '42501'; end if;
  if p_id is null or p_revision is null or p_publish is null or p_revision < 0 or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text) > 70000
    or jsonb_typeof(p_data->'stops') is distinct from 'array' or jsonb_array_length(p_data->'stops') > 12
    or jsonb_typeof(p_data->'images') is distinct from 'array' or jsonb_array_length(p_data->'images') > 6
    or jsonb_typeof(p_data->'themes') is distinct from 'array' or jsonb_array_length(p_data->'themes') > 6
    or jsonb_typeof(p_data->'tags') is distinct from 'array' or jsonb_array_length(p_data->'tags') > 12
    or length(coalesce(p_data->>'title', '')) > 100 or length(coalesce(p_data->>'description', '')) > 3000
    or length(coalesce(p_data->>'audience', '')) > 120
  then raise exception 'invalid course' using errcode = '22023'; end if;

  if exists (select 1 from jsonb_array_elements(p_data->'stops') s
    where jsonb_typeof(s->'images') is distinct from 'array' or jsonb_array_length(s->'images') > 3)
  then raise exception 'invalid stops' using errcode = '22023'; end if;

  with files(path) as (
    select p_data->>'cover' where coalesce(p_data->>'cover', '') <> ''
    union all select jsonb_array_elements_text(p_data->'images')
    union all select jsonb_array_elements_text(s->'images') from jsonb_array_elements(p_data->'stops') s
  )
  select count(*) <> count(distinct path) or coalesce(bool_or(path is null or
    path !~ ('^' || uid || '/' || p_id || '/[0-9a-f-]{36}\.webp$') or o.name is null), false)
  into bad_images from files f left join storage.objects o on o.bucket_id = 'daylog-course-images' and o.name = f.path;
  if bad_images then raise exception 'invalid image' using errcode = '22023'; end if;

  if p_revision = 0 then
    insert into public.courses(id, slug, region_id, author_id, author_display_name, title, description, revision)
    values (p_id, p_id::text, '1100000000', uid,
      left(coalesce(nullif(btrim(auth.jwt()->'user_metadata'->>'name'), ''), 'DAYLOG 여행자'), 80),
      '제목 없는 코스', '작성 중', 0) on conflict (id) do nothing;
  end if;
  select * into c from public.courses where id = p_id and author_id = uid for update;
  if not found then raise exception 'course not found' using errcode = 'P0002'; end if;
  if c.revision <> p_revision then raise exception 'course changed' using errcode = '40001'; end if;
  if c.status = 'archived' then raise exception 'course archived' using errcode = '22023'; end if;

  if p_publish then
    if nullif(btrim(p_data->>'title'), '') is null or coalesce(p_data->>'cover', '') = ''
      or not exists (select 1 from public.regions r where r.id = p_data->>'region'
        and (r.id = '1100000000' or r.parent_id = '1100000000' or exists
          (select 1 from public.regions d where d.id = r.parent_id and d.parent_id = '1100000000')))
      or jsonb_array_length(p_data->'themes') < 1 or jsonb_array_length(p_data->'stops') < 2
      or exists (select 1 from jsonb_array_elements_text(p_data->'themes') t
        where not exists (select 1 from public.course_categories where id = t))
    then raise exception 'publication requirements' using errcode = '22023'; end if;

    select count(*) <> count(distinct regexp_replace(lower(btrim(s->>'name')), '\s+', '', 'g') || '|' ||
      coalesce(nullif(regexp_replace(lower(btrim(s->>'address')), '\s+', '', 'g'), ''),
               round((s->>'latitude')::numeric, 5)::text || ',' || round((s->>'longitude')::numeric, 5)::text))
      into duplicates from jsonb_array_elements(p_data->'stops') s;
    if duplicates or exists (
      select 1 from jsonb_array_elements(p_data->'stops') s where
        coalesce(length(btrim(s->>'name')), 0) not between 1 and 160
        or coalesce(length(btrim(s->>'kind')), 0) not between 1 and 60
        or s->>'sourceRef' = 'mock' or length(coalesce(s->>'address', '')) > 250 or length(coalesce(s->>'note', '')) > 1200
        or ((s->>'latitude') is null) <> ((s->>'longitude') is null)
        or (s->>'latitude')::numeric not between -90 and 90
        or (s->>'longitude')::numeric not between -180 and 180
        or (coalesce(btrim(s->>'address'), '') = '' and (s->>'latitude') is null)
        or (s->>'stayMinutes')::integer not between 1 and 720
        or (s->>'cost')::integer not between 0 and 100000000
        or coalesce(s->>'visitTime', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^$'
        or (coalesce(s->>'link', '') <> '' and s->>'link' !~ '^https?://[^[:space:]]+$')
    ) or (p_data->>'cost')::integer not between 0 and 100000000
    then raise exception 'invalid destinations' using errcode = '22023'; end if;

    -- Route information is fetched transiently by the web server. Draft clients cannot persist claimed provider metrics.
    select sum((s->>'stayMinutes')::integer) into total_stay from jsonb_array_elements(p_data->'stops') s;
    delete from public.course_images where course_id = p_id;
    delete from public.course_category_links where course_id = p_id;
    with removed as (delete from public.course_stops where course_id = p_id returning place_id)
      delete from public.places p where p.course_owned and p.id in (select place_id from removed)
        and not exists (select 1 from public.course_stops s where s.place_id = p.id and s.course_id <> p_id);
    insert into public.course_category_links select p_id, t from jsonb_array_elements_text(p_data->'themes') t on conflict do nothing;
    insert into public.course_images values (p_id, 0, p_data->>'cover');
    insert into public.course_images select p_id, ordinality::smallint, value from jsonb_array_elements_text(p_data->'images') with ordinality;
    for stop in select value from jsonb_array_elements(p_data->'stops') loop
      ordinal := ordinal + 1;
      insert into public.places(region_id, name, kind, address, latitude, longitude, course_owned)
        values (p_data->>'region', btrim(stop->>'name'), btrim(stop->>'kind'), nullif(btrim(stop->>'address'), ''),
          (stop->>'latitude')::numeric, (stop->>'longitude')::numeric, true) returning id into place;
      insert into public.course_stops(course_id,position,place_id,visit_time,stay_minutes,recommendation,cost,reservation,reference_url,source_ref)
        values (p_id, ordinal, place, nullif(stop->>'visitTime', '')::time, (stop->>'stayMinutes')::smallint,
          coalesce(stop->>'note', ''), (stop->>'cost')::integer, coalesce((stop->>'reservation')::boolean,false),
          nullif(stop->>'link', ''), left(stop->>'sourceRef', 150));
      insert into public.course_stop_images select p_id, ordinal, ordinality::smallint, value
        from jsonb_array_elements_text(stop->'images') with ordinality;
    end loop;
    update public.courses set status = 'published', published_at = case when status = 'published' then published_at else now() end,
      live_revision = revision + 1, title = btrim(p_data->>'title'), description = coalesce(p_data->>'description',''),
      region_id = p_data->>'region', audience = left(coalesce(p_data->>'audience',''),120), cost = (p_data->>'cost')::integer,
      tags = array(select left(value,30) from jsonb_array_elements_text(p_data->'tags')),
      duration_minutes = nullif(total_stay,0), verified_distance_meters = null, image_url = null
      where id = p_id;
    insert into public.course_versions(course_id, revision, snapshot) values (p_id, c.revision + 1, public.daylog_course_content(p_id));
  end if;
  update public.courses set draft_data = p_data, draft_revision = revision + 1, revision = revision + 1 where id = p_id returning * into c;
  return jsonb_build_object('id', c.id, 'slug', c.slug, 'status', c.status, 'revision', c.revision, 'liveRevision', c.live_revision);
end;
$$;

create function public.daylog_course_status(p_id uuid, p_revision integer, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_status is null or p_status not in ('private', 'published', 'archived') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  update public.courses c set status = p_status, revision = revision + 1,
    published_at = case when p_status = 'published' and status <> 'published' then now() else published_at end
    where id = p_id and author_id = (select auth.uid()) and revision = p_revision and status <> 'archived'
      and (p_status = 'archived' or live_revision is not null)
    returning jsonb_build_object('id', c.id, 'status', c.status, 'revision', c.revision) into result;
  if result is null then raise exception 'course unavailable or changed' using errcode = '40001'; end if;
  return result;
end;
$$;

create function public.daylog_reactions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'like', coalesce((select jsonb_agg(c.slug) from public.course_likes l join public.courses c on c.id = l.course_id
      where l.user_id = (select auth.uid()) and c.status = 'published' and c.published_at <= now()), '[]'),
    'bookmark', coalesce((select jsonb_agg(c.slug) from public.course_bookmarks b join public.courses c on c.id = b.course_id
      where b.user_id = (select auth.uid()) and c.status = 'published' and c.published_at <= now()), '[]')
  );
$$;

create function public.daylog_react(p_slug text, p_type text, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then raise exception 'login required' using errcode = '42501'; end if;
  select id into cid from public.courses where slug = p_slug and status = 'published' and published_at <= now() for share;
  if cid is null then raise exception 'course not found' using errcode = 'P0002'; end if;
  if p_active is null then raise exception 'invalid reaction' using errcode = '22023'; end if;
  if p_type = 'like' then
    if p_active then insert into public.course_likes values (uid, cid) on conflict do nothing;
    else delete from public.course_likes where user_id = uid and course_id = cid; end if;
  elsif p_type = 'bookmark' then
    if p_active then insert into public.course_bookmarks values (uid, cid) on conflict do nothing;
    else delete from public.course_bookmarks where user_id = uid and course_id = cid; end if;
  else raise exception 'invalid reaction' using errcode = '22023';
  end if;
  return jsonb_build_object('active', p_active, 'likes', (select count(*) from public.course_likes where course_id = cid),
      'bookmarks', (select count(*) from public.course_bookmarks where course_id = cid));
end;
$$;

create function public.daylog_record_schedule(p_user uuid, p_slug text, p_date date, p_revision integer, p_travel integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  c public.courses%rowtype;
  travel integer;
begin
  if p_user is null then raise exception 'login required' using errcode = '42501'; end if;
  if p_date is null or p_date < date '1900-01-01' or p_date > date '9999-12-31' then
    raise exception 'invalid date' using errcode = '22023';
  end if;
  select * into c from public.courses where slug = p_slug and status = 'published' and published_at <= now() for share;
  if not found then raise exception 'course not found' using errcode = 'P0002'; end if;
  if p_revision = c.live_revision and p_travel between 0 and 1440 then travel := p_travel; end if;
  insert into public.scheduled_courses(user_id, course_id, schedule_date, snapshot)
    values (p_user, c.id, p_date, jsonb_build_object('slug', c.slug, 'title', c.title, 'revision', c.live_revision,
      'duration', case when travel is null then c.duration_minutes else coalesce(c.duration_minutes,0) + travel end))
    on conflict do nothing;
  return found;
end;
$$;
create function public.daylog_schedule(p_slug text, p_date date) returns boolean
language sql security definer set search_path = '' as $$
  select public.daylog_record_schedule(auth.uid(), p_slug, p_date, null, null);
$$;
revoke all on function public.daylog_record_schedule(uuid,text,date,integer,integer) from public, anon, authenticated;
grant execute on function public.daylog_record_schedule(uuid,text,date,integer,integer) to service_role;

revoke all on function public.daylog_course_content(uuid,boolean), public.daylog_public_courses(text),
  public.daylog_owner_courses(uuid), public.daylog_save_course(uuid,integer,jsonb,boolean),
  public.daylog_course_status(uuid,integer,text), public.daylog_reactions(), public.daylog_react(text,text,boolean),
  public.daylog_schedule(text,date) from public, anon, authenticated;
grant execute on function public.daylog_public_courses(text) to anon, authenticated;
grant execute on function public.daylog_owner_courses(uuid), public.daylog_save_course(uuid,integer,jsonb,boolean),
  public.daylog_course_status(uuid,integer,text), public.daylog_reactions(), public.daylog_react(text,text,boolean),
  public.daylog_schedule(text,date) to authenticated;

-- Introduction is optional, including on the normalized public projection.
alter table public.courses drop constraint courses_description_check;
commit;
