begin;

create table public.user_boats (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '나의 첫 돛단배' check (length(btrim(name)) between 1 and 40),
  design text not null default 'ocean' check (design in ('ocean', 'white')),
  created_at timestamptz not null default now()
);
create table public.voyages (
  id uuid primary key,
  user_id uuid not null references public.user_boats(user_id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete restrict,
  course_revision integer,
  boat_name text not null,
  boat_design text not null check (boat_design in ('ocean','white')),
  title text not null,
  region_id text not null,
  expected_minutes integer,
  schedule_date date,
  status text not null default 'in_progress' check (status in ('in_progress','paused','completed','abandoned')),
  outcome text check (outcome in ('full','partial')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  active_since timestamptz default now(),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  revision integer not null default 0,
  last_write uuid,
  foreign key (course_id, course_revision) references public.course_versions on delete restrict,
  check ((status = 'completed') = (outcome is not null)),
  check ((status in ('completed','abandoned')) = (finished_at is not null)),
  check ((status = 'in_progress') = (active_since is not null))
);
create unique index one_active_voyage on public.voyages(user_id) where status in ('in_progress','paused');
create index daylog_voyages_owner on public.voyages(user_id, started_at desc);
create index daylog_completed_course on public.voyages(course_id) where outcome = 'full';

-- An immutable stop snapshot and its current visit record share the same identity.
create table public.voyage_stops (
  voyage_id uuid not null references public.voyages(id) on delete cascade,
  position smallint not null check (position between 1 and 12),
  place jsonb not null,
  status text not null default 'pending' check (status in ('pending','visited','skipped')),
  visited_at timestamptz,
  verification text check (verification in ('verified','manual','unavailable')),
  note text not null default '' check (length(note) <= 1200),
  revision integer not null default 0,
  last_write uuid,
  primary key (voyage_id, position),
  check ((status = 'visited') = (visited_at is not null)),
  check ((status = 'visited') = (verification is not null))
);
create table public.voyage_photos (
  id uuid primary key,
  user_id uuid not null references public.user_boats(user_id) on delete cascade,
  voyage_id uuid not null,
  stop_position smallint not null,
  position integer not null,
  file_bytes integer not null check (file_bytes between 1 and 2097152),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','ready','deleting')),
  foreign key (voyage_id, stop_position) references public.voyage_stops on delete cascade
);
create index daylog_voyage_photos_stop on public.voyage_photos(voyage_id, stop_position, position);
create index daylog_voyage_photos_quota on public.voyage_photos(user_id);
create table public.voyage_journals (
  voyage_id uuid primary key references public.voyages(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 100),
  introduction text not null default '' check (length(introduction) <= 2000),
  cover_id uuid references public.voyage_photos(id) on delete set null,
  published boolean not null default false,
  revision integer not null default 0,
  last_write uuid
);

alter table public.user_boats enable row level security;
alter table public.voyages enable row level security;
alter table public.voyage_stops enable row level security;
alter table public.voyage_photos enable row level security;
alter table public.voyage_journals enable row level security;
revoke all on public.user_boats, public.voyages, public.voyage_stops, public.voyage_photos, public.voyage_journals from public, anon, authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('daylog-voyage-photos','daylog-voyage-photos',false,2097152,array['image/webp']);
-- The new bucket has no direct user policies. Express uses a server-only client after a database authorization check.

create function public.daylog_voyage_photo_path(p_user uuid, p_voyage uuid, p_photo uuid) returns text
language sql immutable set search_path = '' as $$
  select p_user::text || '/' || p_voyage::text || '/' || p_photo::text || '.webp';
$$;

create function public.daylog_ensure_boat() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'login required' using errcode = '42501'; end if;
  insert into public.user_boats(user_id) values (auth.uid()) on conflict do nothing;
end;
$$;

create function public.daylog_voyage_summary(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',v.id,'title',v.title,'region',v.region_id,'courseId',v.course_id,
    'status',v.status,'outcome',v.outcome,'startedAt',v.started_at,'finishedAt',v.finished_at,
    'scheduleDate',v.schedule_date,'expectedMinutes',v.expected_minutes,'revision',v.revision,
    'activeSeconds',v.active_seconds + case when v.active_since is null then 0 else greatest(0,floor(extract(epoch from now()-v.active_since)))::integer end,
    'visited', (select count(*) from public.voyage_stops s where s.voyage_id=v.id and s.status='visited'),
    'total', (select count(*) from public.voyage_stops s where s.voyage_id=v.id),
    'photos', (select count(*) from public.voyage_photos p where p.voyage_id=v.id and p.status='ready'),
    'journalPublished', (select j.published from public.voyage_journals j where j.voyage_id=v.id))
  from public.voyages v where v.id=p_id;
$$;

create function public.daylog_voyage_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.daylog_ensure_boat();
  return (select jsonb_build_object('boat',jsonb_build_object('name',name,'design',design,'createdAt',created_at),
    'voyages',coalesce((select jsonb_agg(public.daylog_voyage_summary(id) order by started_at desc,id) from public.voyages where user_id=uid),'[]'),
    'started',(select count(*) from public.voyages where user_id=uid),
    'full',(select count(*) from public.voyages where user_id=uid and outcome='full'))
    from public.user_boats where user_id=uid);
end;
$$;

create function public.daylog_boat_update(p_name text, p_design text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_name is null or length(btrim(p_name)) not between 1 and 40 or p_design is null or p_design not in ('ocean','white')
    then raise exception 'invalid boat' using errcode = '22023'; end if;
  perform public.daylog_ensure_boat();
  update public.user_boats set name=btrim(p_name),design=p_design where user_id=auth.uid();
  return public.daylog_voyage_account();
end;
$$;

create function public.daylog_voyage_start(p_id uuid,p_course uuid,p_date date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c public.courses%rowtype;
  content jsonb;
  fixed_revision integer;
  scheduled record;
  boat public.user_boats%rowtype;
  existing uuid;
begin
  if p_id is null or p_course is null then raise exception 'invalid trip' using errcode = '22023'; end if;
  perform public.daylog_ensure_boat();
  -- Serializes starts and quota reservations for an account.
  select * into boat from public.user_boats where user_id=uid for update;
  select id into existing from public.voyages where id=p_id and user_id=uid and course_id=p_course;
  if found then return jsonb_build_object('id',existing,'existing',false); end if;
  select id into existing from public.voyages where user_id=uid and status in ('in_progress','paused');
  if found then return jsonb_build_object('id',existing,'existing',true); end if;
  select * into c from public.courses where id=p_course and status <> 'archived'
    and ((status='published' and published_at <= now()) or author_id=uid) for share;
  if not found then raise exception 'course not found' using errcode = 'P0002'; end if;
  if c.live_revision is not null then
    select revision,snapshot into fixed_revision,content from public.course_versions where course_id=c.id and revision=c.live_revision;
  else
    content := coalesce(c.draft_data,public.daylog_course_content(c.id));
  end if;
  if jsonb_typeof(content->'stops') is distinct from 'array' or jsonb_array_length(content->'stops') not between 2 and 12
    or exists (select 1 from jsonb_array_elements(content->'stops') s
      where coalesce(length(btrim(s->>'name')),0) not between 1 and 160 or coalesce(length(btrim(s->>'kind')),0) not between 1 and 60)
    then raise exception 'course requires 2 to 12 valid stops' using errcode = '22023'; end if;
  select schedule_date,snapshot into scheduled from public.scheduled_courses
    where user_id=uid and course_id=c.id and schedule_date=coalesce(p_date,(now() at time zone 'Asia/Seoul')::date);
  insert into public.voyages(id,user_id,course_id,course_revision,boat_name,boat_design,title,region_id,expected_minutes,schedule_date)
    values (p_id,uid,c.id,fixed_revision,boat.name,boat.design,left(coalesce(nullif(btrim(content->>'title'),''),c.title),100),
      coalesce(nullif(content->>'region',''),c.region_id),
      coalesce(case when (scheduled.snapshot->>'revision')::integer = fixed_revision then (scheduled.snapshot->>'duration')::integer end,
        c.duration_minutes,(select sum((s->>'stayMinutes')::integer) from jsonb_array_elements(content->'stops') s
          where jsonb_typeof(s->'stayMinutes')='number' and s->>'stayMinutes' ~ '^[0-9]{1,3}$')),
      scheduled.schedule_date);
  insert into public.voyage_stops(voyage_id,position,place)
    select p_id,ordinality,jsonb_build_object('name',left(value->>'name',160),'kind',left(value->>'kind',60),
      'address',left(value->>'address',250),'visitTime',left(value->>'visitTime',8),'stayMinutes',value->'stayMinutes',
      'note',left(value->>'note',1200),'link',left(value->>'link',500),
      'latitude',case when jsonb_typeof(value->'latitude')='number' and (value->>'latitude')::numeric between -90 and 90 then value->'latitude' end,
      'longitude',case when jsonb_typeof(value->'longitude')='number' and (value->>'longitude')::numeric between -180 and 180 then value->'longitude' end)
    from jsonb_array_elements(content->'stops') with ordinality;
  return jsonb_build_object('id',p_id,'existing',false);
end;
$$;

create function public.daylog_voyage_detail(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_voyage_summary(v.id) || jsonb_build_object(
    'courseRevision',v.course_revision,'courseSlug',case when c.status='published' and c.published_at<=now() then c.slug end,
    'boat',jsonb_build_object('name',v.boat_name,'design',v.boat_design),
    'journal',(select jsonb_build_object('title',j.title,'introduction',j.introduction,'published',j.published,'cover',j.cover_id,'revision',j.revision)
      from public.voyage_journals j where j.voyage_id=v.id),
    'stops',(select jsonb_agg(s.place||jsonb_build_object('position',s.position,'status',s.status,'visitNote',s.note,
      'visitedAt',s.visited_at,'verification',s.verification,'revision',s.revision,
      'pendingPhotos',coalesce((select jsonb_agg(p.id order by p.position,p.id) from public.voyage_photos p
        where p.voyage_id=v.id and p.stop_position=s.position and p.status<>'ready'),'[]'),
      'photos',coalesce((select jsonb_agg(p.id order by p.position,p.id) from public.voyage_photos p
        where p.voyage_id=v.id and p.stop_position=s.position and p.status='ready'),'[]')) order by s.position)
      from public.voyage_stops s where s.voyage_id=v.id))
  from public.voyages v join public.courses c on c.id=v.course_id
  where v.id=p_id and v.user_id=(select auth.uid());
$$;

create function public.daylog_visit_save(
  p_id uuid,p_position smallint,p_revision integer,p_write uuid,p_status text,p_note text,p_locate boolean,
  p_lat double precision default null,p_lon double precision default null,p_accuracy double precision default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.voyages%rowtype;
  s public.voyage_stops%rowtype;
  checked text;
  distance double precision;
  a double precision;
  radius_m constant integer := 150;
  max_accuracy_m constant integer := 75;
begin
  if p_write is null or p_revision is null or p_status is null or p_status not in ('pending','visited','skipped')
    or p_note is null or length(p_note)>1200 or p_locate is null
    then raise exception 'invalid visit' using errcode = '22023'; end if;
  select * into v from public.voyages where id=p_id and user_id=auth.uid() for update;
  if not found then raise exception 'voyage not found' using errcode = 'P0002'; end if;
  select * into s from public.voyage_stops where voyage_id=p_id and position=p_position;
  if not found then raise exception 'stop not found' using errcode = 'P0002'; end if;
  if s.last_write=p_write then return public.daylog_voyage_detail(p_id); end if;
  if v.status <> 'in_progress' or s.revision <> p_revision then raise exception 'visit state conflict' using errcode = '40001'; end if;
  if p_status='visited' then
    checked := case when s.status='visited' and not p_locate then s.verification when p_locate then 'unavailable' else 'manual' end;
    if p_locate and p_lat between -90 and 90 and p_lon between -180 and 180 and p_accuracy between 0 and max_accuracy_m
      and s.place->>'latitude' is not null and s.place->>'longitude' is not null then
      a := sin(radians(p_lat-(s.place->>'latitude')::double precision)/2)^2
        + cos(radians(p_lat))*cos(radians((s.place->>'latitude')::double precision))*sin(radians(p_lon-(s.place->>'longitude')::double precision)/2)^2;
      distance := 12742000 * asin(sqrt(least(1,greatest(0,a))));
      if distance + p_accuracy <= radius_m then checked := 'verified'; end if;
    end if;
  end if;
  update public.voyage_stops set status=p_status,note=p_note,verification=checked,revision=revision+1,last_write=p_write,
    visited_at=case when p_status='visited' then coalesce(s.visited_at,now()) end
    where voyage_id=p_id and position=p_position;
  return public.daylog_voyage_detail(p_id);
end;
$$;

create function public.daylog_voyage_status(p_id uuid,p_revision integer,p_write uuid,p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.voyages%rowtype;
  result text;
begin
  if p_write is null or p_revision is null or p_status is null or p_status not in ('in_progress','paused','completed','abandoned')
    then raise exception 'invalid voyage state' using errcode = '22023'; end if;
  select * into v from public.voyages where id=p_id and user_id=auth.uid() for update;
  if not found then raise exception 'voyage not found' using errcode = 'P0002'; end if;
  if v.last_write=p_write or v.status=p_status then return public.daylog_voyage_detail(p_id); end if;
  if v.revision<>p_revision or v.status not in ('in_progress','paused')
    or (v.status='paused' and p_status='completed') then raise exception 'voyage state conflict' using errcode = '40001'; end if;
  if p_status='completed' then
    if exists (select 1 from public.voyage_stops where voyage_id=p_id and status='pending')
      then raise exception 'unresolved stops' using errcode = '22023'; end if;
    if exists (select 1 from public.voyage_photos where voyage_id=p_id and status='pending')
      then raise exception 'unfinished upload' using errcode = '22023'; end if;
    result := case when exists (select 1 from public.voyage_stops where voyage_id=p_id and status='skipped') then 'partial' else 'full' end;
    insert into public.voyage_journals(voyage_id,title,cover_id) values (p_id,v.title,
      (select id from public.voyage_photos where voyage_id=p_id and status='ready' order by stop_position,position,id limit 1));
  end if;
  update public.voyages set status=p_status,outcome=result,last_write=p_write,revision=revision+1,
    active_seconds=active_seconds+case when v.active_since is null then 0 else greatest(0,floor(extract(epoch from now()-v.active_since)))::integer end,
    active_since=case when p_status='in_progress' then now() end,
    finished_at=case when p_status in ('completed','abandoned') then now() end
    where id=p_id;
  return public.daylog_voyage_detail(p_id);
end;
$$;

create function public.daylog_voyage_photo_reserve(p_user uuid,p_id uuid,p_position smallint,p_photo uuid,p_size integer,p_digest text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  prior public.voyage_photos%rowtype;
  next_position integer;
  max_account_photos constant integer := 100;
  max_account_bytes constant integer := 104857600;
  max_stop_photos constant integer := 5;
begin
  if p_user is null or p_photo is null or p_size is null or p_size not between 1 and 2097152 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    then raise exception 'invalid photo' using errcode = '22023'; end if;
  perform 1 from public.user_boats where user_id=p_user for update;
  perform 1 from public.voyages where id=p_id and user_id=p_user and status in ('in_progress','paused') for update;
  if not found then raise exception 'voyage not editable' using errcode = 'P0002'; end if;
  perform 1 from public.voyage_stops where voyage_id=p_id and position=p_position;
  if not found then raise exception 'stop not found' using errcode = 'P0002'; end if;
  select * into prior from public.voyage_photos where id=p_photo;
  if found then
    if prior.user_id=p_user and prior.voyage_id=p_id and prior.stop_position=p_position and prior.digest=p_digest and prior.status<>'deleting'
      then return public.daylog_voyage_photo_path(p_user,p_id,p_photo); end if;
    raise exception 'photo id conflict' using errcode = '40001';
  end if;
  if (select count(*) >= max_account_photos or coalesce(sum(file_bytes),0)+p_size > max_account_bytes from public.voyage_photos where user_id=p_user)
    or (select count(*) >= max_stop_photos from public.voyage_photos where voyage_id=p_id and stop_position=p_position)
    then raise exception 'photo limit' using errcode = '22023'; end if;
  select coalesce(max(position),0)+1 into next_position from public.voyage_photos where voyage_id=p_id and stop_position=p_position;
  insert into public.voyage_photos(id,user_id,voyage_id,stop_position,position,file_bytes,digest)
    values (p_photo,p_user,p_id,p_position,next_position,p_size,p_digest);
  return public.daylog_voyage_photo_path(p_user,p_id,p_photo);
end;
$$;

create function public.daylog_voyage_photo_ready(p_user uuid,p_id uuid,p_photo uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.voyages where id=p_id and user_id=p_user and status in ('in_progress','paused') for update;
  if not found then raise exception 'voyage not editable' using errcode = 'P0002'; end if;
  update public.voyage_photos set status='ready'
    where id=p_photo and user_id=p_user and voyage_id=p_id and status in ('pending','ready')
      and exists (select 1 from storage.objects where bucket_id='daylog-voyage-photos'
        and name=public.daylog_voyage_photo_path(p_user,p_id,p_photo));
  return found;
end;
$$;

create function public.daylog_voyage_photo_delete(p_user uuid,p_id uuid,p_photo uuid,p_finish boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.voyages%rowtype;
  photo_status text;
  path text := public.daylog_voyage_photo_path(p_user,p_id,p_photo);
begin
  select * into v from public.voyages where id=p_id and user_id=p_user for update;
  if not found then raise exception 'voyage not found' using errcode = 'P0002'; end if;
  select status into photo_status from public.voyage_photos where id=p_photo and user_id=p_user and voyage_id=p_id;
  if not found then return null; end if;
  if p_finish then
    if photo_status <> 'deleting' or exists (select 1 from storage.objects where bucket_id='daylog-voyage-photos' and name=path)
      then raise exception 'photo not removed' using errcode = '40001'; end if;
    delete from public.voyage_photos where id=p_photo;
  else
    if photo_status<>'deleting' and v.status not in ('in_progress','paused')
      then raise exception 'voyage not editable' using errcode = '40001'; end if;
    update public.voyage_photos set status='deleting' where id=p_photo;
  end if;
  return path;
end;
$$;

create function public.daylog_voyage_photo_order(p_id uuid,p_position smallint,p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.voyages where id=p_id and user_id=auth.uid() and status in ('in_progress','paused') for update;
  if not found then raise exception 'voyage not editable' using errcode = 'P0002'; end if;
  if p_ids is null or cardinality(p_ids)>5 or cardinality(p_ids)<>(
    select count(*) from public.voyage_photos where voyage_id=p_id and stop_position=p_position and status='ready')
    or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x)
    or exists (select 1 from unnest(p_ids) x where not exists
      (select 1 from public.voyage_photos where id=x and voyage_id=p_id and stop_position=p_position and status='ready'))
    then raise exception 'photos changed' using errcode = '40001'; end if;
  update public.voyage_photos p set position=i.ordinality from unnest(p_ids) with ordinality i(id,ordinality) where p.id=i.id;
  return public.daylog_voyage_detail(p_id);
end;
$$;

create function public.daylog_journal_save(p_id uuid,p_revision integer,p_write uuid,p_title text,p_intro text,p_cover uuid,p_public boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.voyage_journals%rowtype;
begin
  if p_write is null or p_revision is null or p_title is null or length(btrim(p_title)) not between 1 and 100
    or p_intro is null or length(p_intro)>2000 or p_public is null
    then raise exception 'invalid journal' using errcode = '22023'; end if;
  select jn.* into j from public.voyage_journals jn join public.voyages v on v.id=jn.voyage_id
    where v.id=p_id and v.user_id=auth.uid() and v.status='completed' for update of jn;
  if not found then raise exception 'journal not found' using errcode = 'P0002'; end if;
  if j.last_write=p_write then return public.daylog_voyage_detail(p_id); end if;
  if j.revision<>p_revision then raise exception 'journal changed' using errcode = '40001'; end if;
  if p_cover is not null and not exists (select 1 from public.voyage_photos
    where id=p_cover and voyage_id=p_id and status='ready') then raise exception 'invalid cover' using errcode = '22023'; end if;
  update public.voyage_journals set title=btrim(p_title),introduction=p_intro,cover_id=p_cover,published=p_public,
    last_write=p_write,revision=revision+1 where voyage_id=p_id;
  return public.daylog_voyage_detail(p_id);
end;
$$;

create function public.daylog_public_journal(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',v.id,'title',j.title,'introduction',j.introduction,'cover',j.cover_id,
    'region',v.region_id,'date',(v.started_at at time zone 'Asia/Seoul')::date,'activeSeconds',v.active_seconds,'outcome',v.outcome,
    'courseTitle',v.title,'courseSlug',case when c.status='published' and c.published_at<=now() then c.slug end,
    'boat',jsonb_build_object('name',v.boat_name,'design',v.boat_design),
    'stops',(select jsonb_agg(jsonb_build_object('position',s.position,'name',s.place->>'name','status',s.status,'visitNote',s.note,
      'photos',coalesce((select jsonb_agg(p.id order by p.position,p.id) from public.voyage_photos p
        where p.voyage_id=v.id and p.stop_position=s.position and p.status='ready'),'[]'))
      order by s.visited_at nulls last,s.position) from public.voyage_stops s where s.voyage_id=v.id))
  from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
    join public.courses c on c.id=v.course_id
  where j.voyage_id=p_id and j.published and v.status='completed';
$$;

create function public.daylog_voyage_photo_access(p_user uuid,p_id uuid,p_photo uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.daylog_voyage_photo_path(p.user_id,p.voyage_id,p.id)
  from public.voyage_photos p join public.voyages v on v.id=p.voyage_id
  where p.id=p_photo and p.voyage_id=p_id and p.status='ready' and
    ((p_user is not null and v.user_id=p_user) or (p_user is null and v.status='completed'
       and exists (select 1 from public.voyage_journals where voyage_id=p_id and published)));
$$;

create or replace function public.daylog_public_courses(p_slug text default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_course_content(c.id,true) || jsonb_build_object(
    'likes',(select count(*) from public.course_likes where course_id=c.id),
    'bookmarks',(select count(*) from public.course_bookmarks where course_id=c.id),
    'completions',(select count(*) from public.voyages v where v.course_id=c.id and v.outcome='full' and v.course_revision is not null))
  from public.courses c where c.status='published' and c.published_at<=now() and (p_slug is null or c.slug=p_slug)
  order by c.published_at desc,c.id;
$$;

revoke all on function public.daylog_ensure_boat(),public.daylog_voyage_summary(uuid),
  public.daylog_voyage_photo_path(uuid,uuid,uuid),public.daylog_voyage_account(),public.daylog_boat_update(text,text),
  public.daylog_voyage_start(uuid,uuid,date),public.daylog_voyage_detail(uuid),
  public.daylog_visit_save(uuid,smallint,integer,uuid,text,text,boolean,double precision,double precision,double precision),
  public.daylog_voyage_status(uuid,integer,uuid,text),public.daylog_voyage_photo_reserve(uuid,uuid,smallint,uuid,integer,text),
  public.daylog_voyage_photo_ready(uuid,uuid,uuid),public.daylog_voyage_photo_delete(uuid,uuid,uuid,boolean),
  public.daylog_voyage_photo_order(uuid,smallint,uuid[]),public.daylog_journal_save(uuid,integer,uuid,text,text,uuid,boolean),
  public.daylog_public_journal(uuid),public.daylog_voyage_photo_access(uuid,uuid,uuid)
from public,anon,authenticated;
grant execute on function public.daylog_voyage_account(),public.daylog_boat_update(text,text),
  public.daylog_voyage_start(uuid,uuid,date),public.daylog_voyage_detail(uuid),
  public.daylog_visit_save(uuid,smallint,integer,uuid,text,text,boolean,double precision,double precision,double precision),
  public.daylog_voyage_status(uuid,integer,uuid,text),public.daylog_voyage_photo_order(uuid,smallint,uuid[]),
  public.daylog_journal_save(uuid,integer,uuid,text,text,uuid,boolean) to authenticated;
grant execute on function public.daylog_public_journal(uuid) to anon,authenticated;
grant execute on function public.daylog_voyage_photo_reserve(uuid,uuid,smallint,uuid,integer,text),
  public.daylog_voyage_photo_ready(uuid,uuid,uuid),public.daylog_voyage_photo_delete(uuid,uuid,uuid,boolean),
  public.daylog_voyage_photo_access(uuid,uuid,uuid) to service_role;
commit;
