begin;

-- Existing voyages keep their original visit and completion rules.
alter table public.voyages add column if not exists visit_policy text not null default 'legacy'
  check (visit_policy in ('legacy','photo'));
alter table public.voyages alter column visit_policy set default 'photo';
alter table public.voyage_stops drop constraint voyage_stops_verification_check;
alter table public.voyage_stops add constraint voyage_stops_verification_check
  check (verification in ('verified','manual','unavailable','photo'));
alter table public.daylog_settings drop constraint daylog_settings_key_check;
alter table public.daylog_settings add constraint daylog_settings_key_check
  check (key in ('voyage_photo_count','voyage_photo_bytes') or (key='voyage_gps_enabled' and value=1));

create function public.daylog_voyage_gps_enabled() returns boolean
language sql stable set search_path='' as $$
  select exists (select 1 from public.daylog_settings where key='voyage_gps_enabled' and value=1);
$$;
revoke all on function public.daylog_voyage_gps_enabled() from public,anon,authenticated,service_role;

-- Call only while holding the voyage row lock, after changing ready evidence.
create function public.daylog_sync_voyage_photo_visit(v public.voyages,p_position smallint) returns void
language plpgsql set search_path='' as $$
declare
  has_photo boolean;
  all_visited boolean;
begin
  select exists (select 1 from public.voyage_photos where voyage_id=v.id and stop_position=p_position and status='ready') into has_photo;
  update public.voyage_stops set status=case when has_photo then 'visited' else 'pending' end,
    verification=case when has_photo then 'photo' end, visited_at=case when has_photo then now() end,
    revision=revision+1,last_write=null
    where voyage_id=v.id and position=p_position and (status='visited')<>has_photo;
  select not exists (select 1 from public.voyage_stops where voyage_id=v.id and status<>'visited') into all_visited;

  if v.status='completed' then
    -- Keep the journal and the original finish time while evidence is edited.
    update public.voyages set outcome=case when all_visited then 'full' else 'partial' end,
      revision=revision+1,last_write=null
      where id=v.id and outcome is distinct from (case when all_visited then 'full' else 'partial' end);
  elsif all_visited then
    insert into public.voyage_journals(voyage_id,title,cover_id) values (v.id,v.title,
      (select id from public.voyage_photos where voyage_id=v.id and status='ready' order by stop_position,position,id limit 1));
    update public.voyages set status='completed',outcome='full',finished_at=now(),active_since=null,
      active_seconds=active_seconds+case when v.active_since is null then 0
        else greatest(0,floor(extract(epoch from now()-v.active_since)))::integer end,
      revision=revision+1,last_write=null where id=v.id;
  end if;
end;
$$;
revoke all on function public.daylog_sync_voyage_photo_visit(public.voyages,smallint) from public,anon,authenticated,service_role;


create or replace function public.daylog_voyage_detail(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_voyage_summary(v.id) || jsonb_build_object(
    'visitPolicy',v.visit_policy,'gpsEnabled',public.daylog_voyage_gps_enabled(),
    'courseRevision',v.course_revision,'courseSlug',case when c.status='published' and c.published_at<=now() and not public.daylog_blocked(c.author_id,auth.uid()) then c.slug end,
    'boat',jsonb_build_object('name',v.boat_name,'design',v.boat_design,'equipment',v.boat_equipment),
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

create or replace function public.daylog_visit_save(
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
  p_locate := p_locate and public.daylog_voyage_gps_enabled();
  if v.visit_policy='photo' then
    if v.status='abandoned' or s.revision<>p_revision then raise exception 'visit state conflict' using errcode='40001'; end if;
    if p_status<>s.status then raise exception 'photo determines visit status' using errcode='22023'; end if;
  elsif v.status <> 'in_progress' or s.revision <> p_revision then raise exception 'visit state conflict' using errcode = '40001'; end if;
  if p_status='visited' then
    checked := case when s.status='visited' and not p_locate then s.verification when p_locate then 'unavailable' else 'manual' end;
    if p_locate and p_lat between -90 and 90 and p_lon between -180 and 180 and p_accuracy between 0 and max_accuracy_m
      and s.place->>'latitude' is not null and s.place->>'longitude' is not null then
      a := sin(radians(p_lat-(s.place->>'latitude')::double precision)/2)^2
        + cos(radians(p_lat))*cos(radians((s.place->>'latitude')::double precision))*sin(radians(p_lon-(s.place->>'longitude')::double precision)/2)^2;
      distance := 12742000 * asin(sqrt(least(1,greatest(0,a))));
      if distance + p_accuracy <= radius_m then checked := 'verified'; end if;
    end if;
    if v.visit_policy='photo' and checked<>'verified' then checked := s.verification; end if;
  end if;
  update public.voyage_stops set status=p_status,note=p_note,verification=checked,revision=revision+1,last_write=p_write,
    visited_at=case when p_status='visited' then coalesce(s.visited_at,now()) end
    where voyage_id=p_id and position=p_position;
  return public.daylog_voyage_detail(p_id);
end;
$$;

create or replace function public.daylog_voyage_status(p_id uuid,p_revision integer,p_write uuid,p_status text) returns jsonb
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
    if v.visit_policy='photo' then raise exception 'photos determine voyage completion' using errcode='22023'; end if;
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

create or replace function public.daylog_voyage_photo_reserve(p_user uuid,p_id uuid,p_position smallint,p_photo uuid,p_size integer,p_digest text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  prior public.voyage_photos%rowtype;
  next_position integer;
  max_account_photos integer := coalesce((select value from public.daylog_settings where key='voyage_photo_count'),100);
  max_account_bytes bigint := coalesce((select value from public.daylog_settings where key='voyage_photo_bytes'),104857600);
  max_stop_photos constant integer := 5;
begin
  if p_user is null or p_photo is null or p_size is null or p_size not between 1 and 2097152 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    then raise exception 'invalid photo' using errcode = '22023'; end if;
  perform 1 from public.user_boats where user_id=p_user for update;
  perform 1 from public.voyages where id=p_id and user_id=p_user and (status in ('in_progress','paused') or (visit_policy='photo' and status='completed')) for update;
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

create or replace function public.daylog_voyage_photo_ready(p_user uuid,p_id uuid,p_photo uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v public.voyages%rowtype;
  photo public.voyage_photos%rowtype;
begin
  select * into v from public.voyages where id=p_id and user_id=p_user
    and (status in ('in_progress','paused') or (visit_policy='photo' and status='completed')) for update;
  if not found then raise exception 'voyage not editable' using errcode='P0002'; end if;
  select * into photo from public.voyage_photos where id=p_photo and user_id=p_user and voyage_id=p_id;
  if not found or photo.status='deleting' or not exists (select 1 from storage.objects
    where bucket_id='daylog-voyage-photos' and name=public.daylog_voyage_photo_path(p_user,p_id,p_photo))
    then return false; end if;
  if photo.status='ready' then return true; end if;
  update public.voyage_photos set status='ready' where id=p_photo;
  if v.visit_policy='photo' then perform public.daylog_sync_voyage_photo_visit(v,photo.stop_position); end if;
  return true;
end;
$$;

create or replace function public.daylog_voyage_photo_delete(p_user uuid,p_id uuid,p_photo uuid,p_finish boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.voyages%rowtype;
  photo_status text;
  stop_number smallint;
  path text := public.daylog_voyage_photo_path(p_user,p_id,p_photo);
begin
  select * into v from public.voyages where id=p_id and user_id=p_user for update;
  if not found then raise exception 'voyage not found' using errcode = 'P0002'; end if;
  select status,stop_position into photo_status,stop_number from public.voyage_photos where id=p_photo and user_id=p_user and voyage_id=p_id;
  if not found then return null; end if;
  if p_finish then
    if photo_status <> 'deleting' or exists (select 1 from storage.objects where bucket_id='daylog-voyage-photos' and name=path)
      then raise exception 'photo not removed' using errcode = '40001'; end if;
    delete from public.voyage_photos where id=p_photo;
  else
    if photo_status<>'deleting' and v.status not in ('in_progress','paused') and not (v.visit_policy='photo' and v.status='completed')
      then raise exception 'voyage not editable' using errcode = '40001'; end if;
    update public.voyage_photos set status='deleting' where id=p_photo;
    if v.visit_policy='photo' and photo_status='ready' then
      update public.voyage_journals set cover_id=null,revision=revision+1,last_write=null
        where voyage_id=p_id and cover_id=p_photo;
      perform public.daylog_sync_voyage_photo_visit(v,stop_number);
    end if;
  end if;
  return path;
end;
$$;

create or replace function public.daylog_voyage_photo_order(p_id uuid,p_position smallint,p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.voyages where id=p_id and user_id=auth.uid() and (status in ('in_progress','paused') or (visit_policy='photo' and status='completed')) for update;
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

commit;
