begin;

-- DAYLOG Phase 5: operations. Apply after 20261201~20261204.
-- Admins are the existing public.event_admins members (public.is_seoul_event_admin()).

-- 1. Official recommendations. courses.featured (Phase 1) now means "home exposure".
alter table public.courses
  add column official boolean not null default false,
  add column feature_priority smallint not null default 0 check (feature_priority between 0 and 100),
  add column feature_starts date,
  add column feature_ends date,
  add column content_checked_on date,
  add column content_sources text not null default '' check (length(content_sources) <= 2000),
  add constraint courses_feature_window check (feature_ends is null or feature_starts is null or feature_ends >= feature_starts);
update public.courses set featured = false where featured and author_id is not null;
create index daylog_courses_official on public.courses(feature_priority desc, published_at desc) where official;

-- Upload reservations need an age so failed uploads can be cleaned up.
alter table public.voyage_photos add column created_at timestamptz not null default now();

-- 2. Account flags: test accounts are hidden from listings; restrictions block public writes.
create table public.daylog_account_flags (
  user_id uuid primary key references auth.users(id) on delete cascade,
  test_account boolean not null default false,
  restricted_until timestamptz,
  restriction_reason text not null default '' check (length(restriction_reason) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

-- 3. Regional spots for the home recommendation area. Only data whose storage is permitted
-- (public data such as TourAPI, manual operator entries, official websites) may be stored here.
create table public.daylog_spots (
  id uuid primary key default gen_random_uuid(),
  region_id text not null references public.regions(id),
  category text not null check (category in ('exhibition','food','cafe','unique','shop','walk')),
  name text not null check (length(btrim(name)) between 1 and 120),
  summary text not null default '' check (length(summary) <= 300),
  address text not null check (length(btrim(address)) between 1 and 250),
  latitude numeric(9,6) check (latitude between -90 and 90),
  longitude numeric(9,6) check (longitude between -180 and 180),
  source text not null check (source in ('tourapi','manual','kopis','seoul_open_data','official_site')),
  source_ref text check (source_ref is null or length(source_ref) <= 120),
  source_url text check (source_url is null or (source_url ~ '^https://' and length(source_url) <= 500)),
  verified_on date not null,
  image_url text check (image_url is null or (image_url ~ '^https://' and length(image_url) <= 500)),
  image_license text not null default '' check (image_license in ('','KOGL-1','own','permission')),
  image_credit text not null default '' check (length(image_credit) <= 160),
  status text not null default 'draft' check (status in ('draft','published','closed','hidden')),
  ends_on date,
  priority smallint not null default 0 check (priority between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null)),
  check (image_url is null or image_license <> ''),
  unique (source, source_ref)
);
create index daylog_spots_public on public.daylog_spots(region_id, category, priority desc) where status = 'published';
create table public.daylog_spot_saves (
  user_id uuid references auth.users(id) on delete cascade,
  spot_id uuid references public.daylog_spots on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, spot_id)
);

-- 4. Notices
create table public.daylog_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 4000),
  published boolean not null default false,
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- 5. Admin audit log
create table public.daylog_admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_kind text not null,
  target_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index daylog_admin_actions_recent on public.daylog_admin_actions(created_at desc);

do $$
declare name text;
begin
  foreach name in array array['daylog_account_flags','daylog_spots','daylog_spot_saves','daylog_notices','daylog_admin_actions']
  loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from public,anon,authenticated', name);
  end loop;
end;
$$;

-- Helpers ---------------------------------------------------------------------------------------
create function public.daylog_listed_author(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select p_user is null or not exists(select 1 from public.daylog_account_flags where user_id=p_user and test_account);
$$;
create function public.daylog_assert_active(p_user uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if p_user is not null and exists(select 1 from public.daylog_account_flags
      where user_id=p_user and restricted_until is not null and restricted_until > now())
    then raise exception 'account restricted' using errcode='PT403'; end if;
end;
$$;
create function public.daylog_admin_guard() returns uuid
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.is_seoul_event_admin(),false) then
    raise exception 'admin only' using errcode='42501';
  end if;
  return auth.uid();
end;
$$;
create function public.daylog_admin_log(p_action text,p_kind text,p_target text,p_detail jsonb default '{}') returns void
language sql security definer set search_path='' as $$
  insert into public.daylog_admin_actions(admin_id,action,target_kind,target_id,detail) values(auth.uid(),p_action,p_kind,p_target,coalesce(p_detail,'{}'));
$$;
create function public.daylog_mask_email(p_email text) returns text
language sql immutable set search_path='' as $$
  select case when p_email is null or position('@' in p_email)=0 then null
    else left(split_part(p_email,'@',1),1) || '***@' || split_part(p_email,'@',2) end;
$$;

-- Restriction enforcement. All community writes already call daylog_community_rate.
create or replace function public.daylog_community_rate(p_kind text,p_limit integer) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare window_minute bigint := floor(extract(epoch from clock_timestamp())/60);
declare hits integer;
begin
 if uid is null then raise exception 'login required' using errcode='42501'; end if;
 perform public.daylog_assert_active(uid);
 insert into public.community_rate_limits as r values(uid,p_kind,window_minute,1)
 on conflict(user_id,kind) do update set minute=excluded.minute,count=case when r.minute=excluded.minute then r.count+1 else 1 end
 returning count into hits;
 if hits>p_limit then raise exception 'too many requests' using errcode='PT429'; end if;
end;
$$;
create function public.daylog_restricted_write() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- Requests from the signed-in user only; admin and service paths run without a restricted uid.
  perform public.daylog_assert_active(auth.uid());
  return coalesce(new, old);
end;
$$;
create trigger daylog_courses_restricted before insert or update on public.courses
  for each row when (new.status = 'published') execute function public.daylog_restricted_write();
create trigger daylog_course_likes_restricted before insert on public.course_likes for each row execute function public.daylog_restricted_write();
create trigger daylog_course_bookmarks_restricted before insert on public.course_bookmarks for each row execute function public.daylog_restricted_write();
create trigger daylog_journals_restricted before update of published on public.voyage_journals
  for each row when (new.published and not old.published) execute function public.daylog_restricted_write();

-- Public reads ------------------------------------------------------------------------------------
create or replace function public.daylog_public_courses(p_slug text default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_course_content(c.id,true) || jsonb_build_object(
    -- Reactions and completions from test accounts are not counted toward popularity.
    'likes',(select count(*) from public.course_likes l where l.course_id=c.id and public.daylog_listed_author(l.user_id)),
    'bookmarks',(select count(*) from public.course_bookmarks b where b.course_id=c.id and public.daylog_listed_author(b.user_id)),
    'completions',(select count(*) from public.voyages v where v.course_id=c.id and v.outcome='full' and v.course_revision is not null and public.daylog_listed_author(v.user_id)),
    'official',c.official,
    'featured',c.official and c.featured
      and (c.feature_starts is null or c.feature_starts<=(now() at time zone 'Asia/Seoul')::date)
      and (c.feature_ends is null or c.feature_ends>=(now() at time zone 'Asia/Seoul')::date),
    'featurePriority',c.feature_priority,
    'contentCheckedOn',c.content_checked_on,
    'contentSources',case when c.official then c.content_sources else '' end)
  from public.courses c where c.status='published' and c.published_at<=now() and not public.daylog_blocked(c.author_id,auth.uid())
    and (p_slug is not null or public.daylog_listed_author(c.author_id)) and (p_slug is null or c.slug=p_slug)
  order by c.published_at desc,c.id;
$$;

create function public.daylog_spots_public(p_region text,p_category text default null,p_limit integer default 8) returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',s.id,'region',s.region_id,'category',s.category,'name',s.name,'summary',s.summary,
    'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'source',s.source,'sourceUrl',s.source_url,
    'verifiedOn',s.verified_on,'endsOn',s.ends_on,'image',s.image_url,'imageCredit',s.image_credit,'imageLicense',s.image_license,
    'saved',exists(select 1 from public.daylog_spot_saves v where v.spot_id=s.id and v.user_id=auth.uid()))
  from public.daylog_spots s
  where s.status='published' and (s.ends_on is null or s.ends_on>=(now() at time zone 'Asia/Seoul')::date)
    and (p_category is null or s.category=p_category)
    and (s.region_id=p_region or exists(select 1 from public.regions r where r.id=s.region_id and r.parent_id=p_region)
      or exists(select 1 from public.regions r where r.id=p_region and r.parent_id=s.region_id))
  order by s.priority desc,s.verified_on desc,s.id
  limit greatest(1,least(coalesce(p_limit,8),24));
$$;
create function public.daylog_spot_save(p_id uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_community_rate('spot',40);
  if p_active is null then raise exception 'invalid' using errcode='22023'; end if;
  if p_active then
    if not exists(select 1 from public.daylog_spots where id=p_id and status='published') then raise exception 'spot not found' using errcode='P0002'; end if;
    insert into public.daylog_spot_saves(user_id,spot_id) values(auth.uid(),p_id) on conflict do nothing;
  else delete from public.daylog_spot_saves where user_id=auth.uid() and spot_id=p_id;
  end if;
  return p_active;
end;
$$;
create function public.daylog_spot_saved() returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',s.id,'name',s.name,'category',s.category,'region',s.region_id,'address',s.address,'status',s.status)
  from public.daylog_spot_saves v join public.daylog_spots s on s.id=v.spot_id
  where v.user_id=auth.uid() order by v.created_at desc limit 100;
$$;
create function public.daylog_notices_public() returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',id,'title',title,'body',body,'startsOn',starts_on,'updatedAt',updated_at)
  from public.daylog_notices where published
    and (starts_on is null or starts_on<=(now() at time zone 'Asia/Seoul')::date)
    and (ends_on is null or ends_on>=(now() at time zone 'Asia/Seoul')::date)
  order by coalesce(starts_on,created_at::date) desc,created_at desc limit 5;
$$;

-- Test accounts stay out of the community feed (direct journal URLs still work).
create or replace function public.daylog_community_feed(p_mode text default 'recommended',p_region text default null,p_theme text default null,p_offset integer default 0)
returns setof jsonb language sql stable security definer set search_path='' as $$
 with candidates as materialized (
   select j.voyage_id,j.title,j.introduction,j.cover_id,j.published_at
   from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
 where j.published and v.status='completed' and not public.daylog_blocked(v.user_id,auth.uid()) and public.daylog_listed_author(v.user_id)
   and (p_region is null or v.region_id=p_region or exists(select 1 from public.regions where id=v.region_id and parent_id=p_region))
   and (p_theme is null or v.course_themes ? p_theme)
   and (p_mode <> 'following' or exists(select 1 from public.user_follows f join public.explorer_profiles ep on ep.user_id=f.followed and ep.visible
      where f.follower=auth.uid() and f.followed=v.user_id))
   and (p_mode <> 'saved' or exists(select 1 from public.journal_reactions r where r.user_id=auth.uid() and r.journal_id=v.id and r.kind='bookmark'))
   order by j.published_at desc,j.voyage_id desc
   offset case when p_mode='recommended' then 0 else greatest(0,least(p_offset,10000)) end
   limit case when p_mode='recommended' then 180 else 13 end
 )
 select jsonb_build_object('id',v.id,'title',j.title,'introduction',left(j.introduction,220),'cover',j.cover_id,
   'publishedAt',j.published_at,'region',v.region_id,'visited',(select count(*) from public.voyage_stops s where s.voyage_id=v.id and s.status='visited'),
   'author',public.daylog_public_person(v.user_id,auth.uid()),
   'boat',jsonb_build_object('name',v.boat_name,'design',v.boat_design,'equipment',v.boat_equipment),
   'courseSlug',case when c.status='published' and c.published_at<=now() and not public.daylog_blocked(c.author_id,auth.uid()) then c.slug end,
   'images',coalesce((select jsonb_agg(p.id) from (select id from public.voyage_photos where voyage_id=v.id and status='ready'
      and id is distinct from j.cover_id order by stop_position,position,id limit 3) p),'[]')) || stats.counts
 from candidates j join public.voyages v on v.id=j.voyage_id join public.courses c on c.id=v.course_id
 cross join lateral (select public.daylog_journal_counters(j.voyage_id,auth.uid()) as counts) stats
 order by case when p_mode='recommended' then
   ((stats.counts->>'likes')::bigint + 2*(stats.counts->>'comments')::bigint + greatest(0,14-extract(epoch from (now()-j.published_at))/86400))
   else 0 end desc,j.published_at desc,j.voyage_id desc
 offset case when p_mode='recommended' then greatest(0,least(p_offset,180)) else 0 end limit 13;
$$;

-- Course editor place search over stored spots. Data here comes from sources that permit storage.
create function public.daylog_place_search(p_query text) returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',s.name,'kind',case s.category when 'exhibition' then '전시·공연' when 'food' then '음식점' when 'cafe' then '카페'
      when 'unique' then '이색데이트' when 'shop' then '소품샵' else '산책' end,
    'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'sourceRef','spot:'||s.id,'verifiedOn',s.verified_on)
  from public.daylog_spots s
  where s.status='published' and length(btrim(coalesce(p_query,''))) between 1 and 80
    and (s.ends_on is null or s.ends_on>=(now() at time zone 'Asia/Seoul')::date)
    and (s.name ilike '%'||btrim(p_query)||'%' or s.address ilike '%'||btrim(p_query)||'%')
  order by (s.name ilike btrim(p_query)||'%') desc,s.priority desc,s.name limit 8;
$$;

-- Admin: overview ---------------------------------------------------------------------------------
create function public.daylog_admin_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; storage jsonb := '{}'; failures jsonb := '[]';
begin
  perform public.daylog_admin_guard();
  -- Optional sources differ between environments (isolated tests have no metadata column or events tables).
  if exists(select 1 from information_schema.columns where table_schema='storage' and table_name='objects' and column_name='metadata') then
    execute $q$select coalesce(jsonb_object_agg(bucket_id,jsonb_build_object('files',n,'bytes',b)),'{}') from
      (select bucket_id,count(*) n,coalesce(sum((metadata->>'size')::bigint),0) b from storage.objects where bucket_id like 'daylog%' group by bucket_id) x$q$ into storage;
  else
    select coalesce(jsonb_object_agg(bucket_id,jsonb_build_object('files',n,'bytes',null)),'{}') into storage from
      (select bucket_id,count(*) n from storage.objects where bucket_id like 'daylog%' group by bucket_id) x;
  end if;
  if to_regclass('public.ingestion_runs') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('provider',provider,'status',status,'startedAt',started_at,'error',left(coalesce(error_summary,''),200)) order by started_at desc),'[]')
      from (select * from public.ingestion_runs order by started_at desc limit 10) r$q$ into failures;
  end if;
  select jsonb_build_object(
    'users',(select count(*) from auth.users),
    'testAccounts',(select count(*) from public.daylog_account_flags where test_account),
    'restricted',(select count(*) from public.daylog_account_flags where restricted_until>now()),
    'courses',(select jsonb_object_agg(status,n) from (select status,count(*) n from public.courses group by status) x),
    'official',(select count(*) from public.courses where official and status='published'),
    'officialDrafts',(select count(*) from public.courses where official and status<>'published'),
    'featuredNow',(select count(*) from public.courses where official and featured and status='published'
      and (feature_starts is null or feature_starts<=(now() at time zone 'Asia/Seoul')::date)
      and (feature_ends is null or feature_ends>=(now() at time zone 'Asia/Seoul')::date)),
    'voyages',(select jsonb_object_agg(status,n) from (select status,count(*) n from public.voyages group by status) x),
    'publicJournals',(select count(*) from public.voyage_journals where published),
    'comments',(select count(*) from public.journal_comments),
    'openReports',(select count(*) from public.content_reports where status='open'),
    'spots',(select jsonb_object_agg(status,n) from (select status,count(*) n from public.daylog_spots group by status) x),
    'photos',(select jsonb_build_object('ready',count(*) filter (where status='ready'),'pending',count(*) filter (where status<>'ready'),
       'bytes',coalesce(sum(file_bytes),0)) from public.voyage_photos),
    'settings',(select jsonb_object_agg(key,value) from public.daylog_settings),
    'storage',storage,
    'ingestion',failures,
    'recentActions',(select coalesce(jsonb_agg(jsonb_build_object('action',action,'target',target_kind,'at',created_at) order by created_at desc),'[]')
       from (select * from public.daylog_admin_actions order by created_at desc limit 8) a)
  ) into result;
  return result;
end;
$$;

-- Admin: users --------------------------------------------------------------------------------------
create function public.daylog_admin_users(p_query text default null,p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  if p_query is not null and length(p_query)>80 then raise exception 'invalid' using errcode='22023'; end if;
  return query
  select jsonb_build_object('id',u.id,'email',public.daylog_mask_email(to_jsonb(u)->>'email'),
    'createdAt',to_jsonb(u)->>'created_at','lastSignIn',to_jsonb(u)->>'last_sign_in_at',
    'nickname',p.nickname,'publicProfile',coalesce(p.visible,false),'admin',exists(select 1 from public.event_admins a where a.user_id=u.id),
    'testAccount',coalesce(f.test_account,false),'restrictedUntil',f.restricted_until,'reason',coalesce(f.restriction_reason,''),
    'courses',(select count(*) from public.courses c where c.author_id=u.id),
    'journals',(select count(*) from public.voyage_journals j join public.voyages v on v.id=j.voyage_id where v.user_id=u.id and j.published),
    'reportsAgainst',(select count(*) from public.content_reports r where r.kind='profile' and r.target=p.public_id))
  from auth.users u left join public.explorer_profiles p on p.user_id=u.id left join public.daylog_account_flags f on f.user_id=u.id
  where p_query is null or btrim(p_query)='' or p.nickname ilike '%'||btrim(p_query)||'%' or (to_jsonb(u)->>'email') ilike '%'||btrim(p_query)||'%'
  order by to_jsonb(u)->>'created_at' desc nulls last,u.id
  offset greatest(0,least(coalesce(p_offset,0),10000)) limit 31;
end;
$$;
create function public.daylog_admin_user_flag(p_user uuid,p_test boolean,p_until timestamptz,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare admin uuid := public.daylog_admin_guard();
begin
  if p_user is null or p_test is null or p_reason is null or length(p_reason)>300 or (p_until is not null and p_until<=now())
    then raise exception 'invalid flag' using errcode='22023'; end if;
  if p_user=admin and p_until is not null then raise exception 'cannot restrict self' using errcode='22023'; end if;
  if not exists(select 1 from auth.users where id=p_user) then raise exception 'user not found' using errcode='P0002'; end if;
  insert into public.daylog_account_flags(user_id,test_account,restricted_until,restriction_reason,updated_at,updated_by)
  values(p_user,p_test,p_until,btrim(p_reason),now(),admin)
  on conflict(user_id) do update set test_account=excluded.test_account,restricted_until=excluded.restricted_until,
    restriction_reason=excluded.restriction_reason,updated_at=now(),updated_by=admin;
  perform public.daylog_admin_log('user_flag','user',p_user::text,jsonb_build_object('test',p_test,'until',p_until,'reason',btrim(p_reason)));
  return true;
end;
$$;

-- Admin: courses ------------------------------------------------------------------------------------
create function public.daylog_admin_courses(p_filter text default 'public',p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  if p_filter is null or p_filter not in ('public','official','all') then raise exception 'invalid' using errcode='22023'; end if;
  return query
  select jsonb_build_object('id',c.id,'slug',c.slug,'title',c.title,'region',c.region_id,'status',c.status,'author',c.author_display_name,
    'official',c.official,'featured',c.featured,'priority',c.feature_priority,'startsOn',c.feature_starts,'endsOn',c.feature_ends,
    'checkedOn',c.content_checked_on,'sources',c.content_sources,'publishedAt',c.published_at,
    'themes',coalesce((select jsonb_agg(category_id order by category_id) from public.course_category_links where course_id=c.id),'[]'),
    'testAuthor',not public.daylog_listed_author(c.author_id),
    'likes',(select count(*) from public.course_likes where course_id=c.id),
    'completions',(select count(*) from public.voyages v where v.course_id=c.id and v.outcome='full'))
  from public.courses c
  where (p_filter='all' and c.status<>'archived') or (p_filter='public' and c.status='published') or (p_filter='official' and c.official)
  order by c.official desc,c.feature_priority desc,c.published_at desc nulls last,c.id
  offset greatest(0,least(coalesce(p_offset,0),10000)) limit 31;
end;
$$;
create function public.daylog_admin_course_update(p_id uuid,p_data jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_official boolean; v_featured boolean; v_priority integer; v_starts date; v_ends date; v_checked date; v_sources text;
begin
  perform public.daylog_admin_guard();
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'invalid' using errcode='22023'; end if;
  begin
    v_official := (p_data->>'official')::boolean; v_featured := (p_data->>'featured')::boolean;
    v_priority := coalesce((p_data->>'priority')::integer,0);
    v_starts := nullif(p_data->>'startsOn','')::date; v_ends := nullif(p_data->>'endsOn','')::date;
    v_checked := nullif(p_data->>'checkedOn','')::date; v_sources := coalesce(p_data->>'sources','');
  exception when others then raise exception 'invalid course settings' using errcode='22023';
  end;
  if v_official is null or v_featured is null or v_priority not between 0 and 100 or length(v_sources)>2000
    or (v_featured and not v_official) or (v_starts is not null and v_ends is not null and v_ends<v_starts)
    or (v_official and (v_checked is null or btrim(v_sources)=''))
    then raise exception 'invalid course settings' using errcode='22023'; end if;
  update public.courses set official=v_official,featured=v_featured,feature_priority=v_priority,feature_starts=v_starts,
    feature_ends=v_ends,content_checked_on=v_checked,content_sources=btrim(v_sources) where id=p_id;
  if not found then raise exception 'course not found' using errcode='P0002'; end if;
  perform public.daylog_admin_log('course_update','course',p_id::text,p_data);
  return true;
end;
$$;
create function public.daylog_admin_course_hide(p_id uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  if p_reason is null or length(btrim(p_reason)) not between 1 and 300 then raise exception 'invalid' using errcode='22023'; end if;
  -- Private keeps the author's content; the author can review it and the public page disappears.
  update public.courses set status='private',featured=false,revision=revision+1 where id=p_id and status='published';
  if not found then raise exception 'course not found' using errcode='P0002'; end if;
  perform public.daylog_admin_log('course_hide','course',p_id::text,jsonb_build_object('reason',btrim(p_reason)));
  return true;
end;
$$;

-- Admin: journals and comments ------------------------------------------------------------------
create function public.daylog_admin_journals(p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  return query
  select jsonb_build_object('id',j.voyage_id,'title',j.title,'publishedAt',j.published_at,'author',public.daylog_public_person(v.user_id,null)->>'nickname',
    'testAuthor',not public.daylog_listed_author(v.user_id),
    'comments',(select count(*) from public.journal_comments c where c.journal_id=j.voyage_id),
    'reports',(select count(*) from public.content_reports r where r.kind='journal' and r.target=j.voyage_id and r.status='open'))
  from public.voyage_journals j join public.voyages v on v.id=j.voyage_id where j.published
  order by j.published_at desc nulls last,j.voyage_id offset greatest(0,least(coalesce(p_offset,0),10000)) limit 31;
end;
$$;
create function public.daylog_admin_journal_hide(p_id uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  if p_reason is null or length(btrim(p_reason)) not between 1 and 300 then raise exception 'invalid' using errcode='22023'; end if;
  update public.voyage_journals set published=false,revision=revision+1 where voyage_id=p_id and published;
  if not found then raise exception 'journal not found' using errcode='P0002'; end if;
  perform public.daylog_admin_log('journal_hide','journal',p_id::text,jsonb_build_object('reason',btrim(p_reason)));
  return true;
end;
$$;
create function public.daylog_admin_comments(p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  return query
  select jsonb_build_object('id',c.id,'journal',c.journal_id,'body',left(c.body,300),'createdAt',c.created_at,
    'author',public.daylog_public_person(c.author,null)->>'nickname',
    'reports',(select count(*) from public.content_reports r where r.kind='comment' and r.target=c.id and r.status='open'))
  from public.journal_comments c order by (select count(*) from public.content_reports r where r.kind='comment' and r.target=c.id and r.status='open') desc,
    c.created_at desc,c.id offset greatest(0,least(coalesce(p_offset,0),10000)) limit 31;
end;
$$;
create function public.daylog_admin_comment_delete(p_id uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare removed record;
begin
  perform public.daylog_admin_guard();
  if p_reason is null or length(btrim(p_reason)) not between 1 and 300 then raise exception 'invalid' using errcode='22023'; end if;
  delete from public.journal_comments where id=p_id returning journal_id,author,left(body,300) as body into removed;
  if not found then raise exception 'comment not found' using errcode='P0002'; end if;
  perform public.daylog_admin_log('comment_delete','comment',p_id::text,jsonb_build_object('reason',btrim(p_reason),'journal',removed.journal_id,'author',removed.author,'body',removed.body));
  return true;
end;
$$;

-- Report status changes are now audited.
create or replace function public.daylog_admin_report_status(p_id uuid,p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_admin_guard();
 if p_status is null or p_status not in ('open','reviewed','dismissed') then raise exception 'invalid status' using errcode='22023'; end if;
 update public.content_reports set status=p_status where id=p_id;
 if found then perform public.daylog_admin_log('report_status','report',p_id::text,jsonb_build_object('status',p_status)); end if;
 return found;
end;
$$;

-- Admin: spots, notices, settings, audit -------------------------------------------------------------
create function public.daylog_admin_spots(p_status text default null,p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  return query
  select to_jsonb(s) - 'created_at' || jsonb_build_object('saves',(select count(*) from public.daylog_spot_saves v where v.spot_id=s.id))
  from public.daylog_spots s where p_status is null or s.status=p_status
  order by s.updated_at desc,s.id offset greatest(0,least(coalesce(p_offset,0),10000)) limit 51;
end;
$$;
create function public.daylog_admin_spot_save(p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
  perform public.daylog_admin_guard();
  if p_id is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'invalid' using errcode='22023'; end if;
  begin
    insert into public.daylog_spots(id,region_id,category,name,summary,address,latitude,longitude,source,source_ref,source_url,verified_on,
      image_url,image_license,image_credit,status,ends_on,priority)
    values(p_id,p_data->>'region',p_data->>'category',btrim(p_data->>'name'),coalesce(btrim(p_data->>'summary'),''),btrim(p_data->>'address'),
      nullif(p_data->>'latitude','')::numeric,nullif(p_data->>'longitude','')::numeric,p_data->>'source',nullif(btrim(p_data->>'sourceRef'),''),
      nullif(btrim(p_data->>'sourceUrl'),''),(p_data->>'verifiedOn')::date,nullif(btrim(p_data->>'image'),''),coalesce(p_data->>'imageLicense',''),
      coalesce(btrim(p_data->>'imageCredit'),''),coalesce(p_data->>'status','draft'),nullif(p_data->>'endsOn','')::date,coalesce((p_data->>'priority')::smallint,0))
    on conflict(id) do update set region_id=excluded.region_id,category=excluded.category,name=excluded.name,summary=excluded.summary,
      address=excluded.address,latitude=excluded.latitude,longitude=excluded.longitude,source=excluded.source,source_ref=excluded.source_ref,
      source_url=excluded.source_url,verified_on=excluded.verified_on,image_url=excluded.image_url,image_license=excluded.image_license,
      image_credit=excluded.image_credit,status=excluded.status,ends_on=excluded.ends_on,priority=excluded.priority,updated_at=now()
    returning id into saved;
  exception
    when check_violation or not_null_violation or foreign_key_violation or invalid_text_representation or datetime_field_overflow
      or invalid_datetime_format or numeric_value_out_of_range or unique_violation then
      raise exception 'invalid spot' using errcode='22023';
  end;
  perform public.daylog_admin_log('spot_save','spot',saved::text,jsonb_build_object('status',p_data->>'status','name',p_data->>'name'));
  return saved;
end;
$$;
create function public.daylog_admin_notices() returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  return query select to_jsonb(n) from public.daylog_notices n order by n.updated_at desc limit 50;
end;
$$;
create function public.daylog_admin_notice_save(p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
  perform public.daylog_admin_guard();
  if p_id is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'invalid' using errcode='22023'; end if;
  begin
    insert into public.daylog_notices(id,title,body,published,starts_on,ends_on)
    values(p_id,btrim(p_data->>'title'),btrim(p_data->>'body'),coalesce((p_data->>'published')::boolean,false),
      nullif(p_data->>'startsOn','')::date,nullif(p_data->>'endsOn','')::date)
    on conflict(id) do update set title=excluded.title,body=excluded.body,published=excluded.published,
      starts_on=excluded.starts_on,ends_on=excluded.ends_on,updated_at=now()
    returning id into saved;
  exception when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'invalid notice' using errcode='22023';
  end;
  perform public.daylog_admin_log('notice_save','notice',saved::text,jsonb_build_object('published',p_data->>'published'));
  return saved;
end;
$$;
create function public.daylog_admin_setting_save(p_key text,p_value bigint) returns boolean
language plpgsql security definer set search_path='' as $$
declare previous bigint;
begin
  perform public.daylog_admin_guard();
  -- Upper bounds keep a typo from removing the storage guard.
  if p_key is null or p_value is null or (p_key='voyage_photo_count' and p_value not between 10 and 1000)
    or (p_key='voyage_photo_bytes' and p_value not between 10485760 and 1073741824) or p_key not in ('voyage_photo_count','voyage_photo_bytes')
    then raise exception 'invalid setting' using errcode='22023'; end if;
  select value into previous from public.daylog_settings where key=p_key;
  update public.daylog_settings set value=p_value where key=p_key;
  perform public.daylog_admin_log('setting_save','setting',p_key,jsonb_build_object('from',previous,'to',p_value));
  return true;
end;
$$;
create function public.daylog_admin_actions_list(p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  return query select jsonb_build_object('id',a.id,'action',a.action,'target',a.target_kind,'targetId',a.target_id,'detail',a.detail,'at',a.created_at,
    'admin',public.daylog_public_person(a.admin_id,null)->>'nickname')
  from public.daylog_admin_actions a order by a.created_at desc,a.id desc offset greatest(0,least(coalesce(p_offset,0),10000)) limit 51;
end;
$$;

-- Storage cleanup preview: objects in DAYLOG buckets no row references, older than the grace period.
create function public.daylog_storage_orphans(p_grace_hours integer default 168) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is not null then perform public.daylog_admin_guard(); end if;
  return query
  select jsonb_build_object('bucket',o.bucket_id,'path',o.name,'createdAt',to_jsonb(o)->>'created_at','bytes',(to_jsonb(o)->'metadata'->>'size')::bigint)
  from storage.objects o
  where o.bucket_id in ('daylog-course-images','daylog-voyage-photos','daylog-explorer-avatars')
    and coalesce((to_jsonb(o)->>'created_at')::timestamptz,'-infinity'::timestamptz) < now()-make_interval(hours=>greatest(24,least(coalesce(p_grace_hours,168),8760)))
    and not exists(select 1 from public.course_images i where o.bucket_id='daylog-course-images' and i.object_path=o.name)
    and not exists(select 1 from public.course_stop_images i where o.bucket_id='daylog-course-images' and i.object_path=o.name)
    and not exists(select 1 from public.voyage_photos p where o.bucket_id='daylog-voyage-photos' and p.status='ready'
      and o.name=p.user_id::text||'/'||p.voyage_id::text||'/'||p.id::text||'.webp')
    and not exists(select 1 from public.explorer_profiles e where o.bucket_id='daylog-explorer-avatars' and e.avatar is not null
      and o.name=e.user_id::text||'/'||e.avatar::text||'.webp')
  order by o.bucket_id,o.name limit 500;
end;
$$;
-- Failed uploads leave reservations behind; drop those older than a day so quota is returned.
create function public.daylog_stale_photo_reservations() returns setof jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null then perform public.daylog_admin_guard(); end if;
  return query
  with removed as (
    delete from public.voyage_photos p where p.status='pending' and p.created_at < now()-interval '1 day'
    returning p.user_id,p.voyage_id,p.id
  ) select jsonb_build_object('bucket','daylog-voyage-photos','path',user_id::text||'/'||voyage_id::text||'/'||id::text||'.webp') from removed;
end;
$$;

create function public.daylog_admin_storage_cleaned(p_removed integer,p_failed integer) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_admin_guard();
  perform public.daylog_admin_log('storage_cleanup','storage',null,jsonb_build_object('removed',p_removed,'failed',p_failed));
  return true;
end;
$$;

-- Account deletion ----------------------------------------------------------------------------------
-- Runs as service role from the server after the user confirms. Returns Storage paths to remove.
create function public.daylog_account_delete_prepare(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare paths jsonb := '[]'; kept integer := 0; removed integer := 0; c record; place_ids uuid[];
begin
  if p_user is null or not exists(select 1 from auth.users where id=p_user) then raise exception 'user not found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,4106));
  -- 1. Own voyage photos and avatar files.
  select paths || coalesce(jsonb_agg(jsonb_build_object('bucket','daylog-voyage-photos','path',p.user_id::text||'/'||p.voyage_id::text||'/'||p.id::text||'.webp')),'[]')
    into paths from public.voyage_photos p where p.user_id=p_user;
  select paths || coalesce(jsonb_agg(jsonb_build_object('bucket','daylog-explorer-avatars','path',user_id::text||'/'||avatar::text||'.webp')),'[]')
    into paths from public.explorer_profiles where user_id=p_user and avatar is not null;
  -- 2. Own voyages go first so they no longer hold the user's courses.
  delete from public.voyages where user_id=p_user;
  delete from public.scheduled_courses where user_id=p_user;
  -- 3. Courses: delete outright when nobody else used them, otherwise scrub and archive.
  for c in select id from public.courses where author_id=p_user loop
    select paths || coalesce(jsonb_agg(jsonb_build_object('bucket','daylog-course-images','path',object_path)),'[]') into paths
      from (select object_path from public.course_images where course_id=c.id union all select object_path from public.course_stop_images where course_id=c.id) x;
    select array_agg(place_id) into place_ids from public.course_stops where course_id=c.id;
    if exists(select 1 from public.voyages where course_id=c.id) or exists(select 1 from public.scheduled_courses where course_id=c.id) then
      delete from public.course_images where course_id=c.id;
      delete from public.course_stops where course_id=c.id;
      delete from public.course_category_links where course_id=c.id;
      update public.course_versions set snapshot=jsonb_build_object('title','삭제된 코스','stops','[]'::jsonb,'deleted',true) where course_id=c.id;
      update public.courses set status='archived',title='삭제된 코스',description='작성자가 탈퇴하여 삭제된 코스입니다.',
        author_display_name='탈퇴한 탐험가',draft_data=null,tags='{}',audience='',image_url=null,official=false,featured=false,
        revision=revision+1 where id=c.id;
      kept := kept+1;
    else
      delete from public.course_versions where course_id=c.id;
      delete from public.courses where id=c.id;
      removed := removed+1;
    end if;
    delete from public.places p where p.id=any(coalesce(place_ids,'{}')) and not exists(select 1 from public.course_stops s where s.place_id=p.id);
  end loop;
  -- 4. Rows that would block auth.users deletion.
  if to_regclass('public.event_submissions') is not null then
    execute 'delete from public.event_submissions where submitted_by=$1' using p_user;
  end if;
  return jsonb_build_object('files',paths,'coursesRemoved',removed,'coursesScrubbed',kept);
end;
$$;

revoke all on function public.daylog_listed_author(uuid),public.daylog_assert_active(uuid),public.daylog_admin_guard(),
  public.daylog_admin_log(text,text,text,jsonb),public.daylog_mask_email(text),public.daylog_restricted_write(),
  public.daylog_spots_public(text,text,integer),public.daylog_spot_save(uuid,boolean),public.daylog_spot_saved(),public.daylog_notices_public(),
  public.daylog_place_search(text),public.daylog_admin_overview(),public.daylog_admin_users(text,integer),public.daylog_admin_user_flag(uuid,boolean,timestamptz,text),
  public.daylog_admin_courses(text,integer),public.daylog_admin_course_update(uuid,jsonb),public.daylog_admin_course_hide(uuid,text),
  public.daylog_admin_journals(integer),public.daylog_admin_journal_hide(uuid,text),public.daylog_admin_comments(integer),
  public.daylog_admin_comment_delete(uuid,text),public.daylog_admin_spots(text,integer),public.daylog_admin_spot_save(uuid,jsonb),
  public.daylog_admin_notices(),public.daylog_admin_notice_save(uuid,jsonb),public.daylog_admin_setting_save(text,bigint),
  public.daylog_admin_actions_list(integer),public.daylog_storage_orphans(integer),public.daylog_stale_photo_reservations(),
  public.daylog_account_delete_prepare(uuid),public.daylog_admin_storage_cleaned(integer,integer)
  from public,anon,authenticated;
grant execute on function public.daylog_spots_public(text,text,integer),public.daylog_notices_public() to anon,authenticated;
grant execute on function public.daylog_spot_save(uuid,boolean),public.daylog_spot_saved(),public.daylog_place_search(text),
  public.daylog_admin_overview(),public.daylog_admin_users(text,integer),public.daylog_admin_user_flag(uuid,boolean,timestamptz,text),
  public.daylog_admin_courses(text,integer),public.daylog_admin_course_update(uuid,jsonb),public.daylog_admin_course_hide(uuid,text),
  public.daylog_admin_journals(integer),public.daylog_admin_journal_hide(uuid,text),public.daylog_admin_comments(integer),
  public.daylog_admin_comment_delete(uuid,text),public.daylog_admin_spots(text,integer),public.daylog_admin_spot_save(uuid,jsonb),
  public.daylog_admin_notices(),public.daylog_admin_notice_save(uuid,jsonb),public.daylog_admin_setting_save(text,bigint),
  public.daylog_admin_actions_list(integer),public.daylog_storage_orphans(integer),public.daylog_stale_photo_reservations(),public.daylog_admin_storage_cleaned(integer,integer) to authenticated;
grant execute on function public.daylog_storage_orphans(integer),public.daylog_stale_photo_reservations(),public.daylog_account_delete_prepare(uuid) to service_role;
commit;
