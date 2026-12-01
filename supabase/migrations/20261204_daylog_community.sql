begin;

create table public.explorer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  nickname text not null default '탐험가' check (length(btrim(nickname)) between 1 and 35),
  introduction text not null default '' check (length(introduction)<=500),
  visible boolean not null default false,
  show_collection boolean not null default false,
  avatar uuid
);
create table public.boat_items (
  id text primary key,
  slot text not null check (slot in ('preset','hull','hull_color','sail','sail_color','flag','ornament')),
  name text not null,
  basic boolean not null default false,
  presets text[] not null default '{}'
);
create table public.user_boat_items (
  user_id uuid references auth.users(id) on delete cascade,
  item_id text references public.boat_items,
  acquired_at timestamptz not null default now(),
  reason text not null,
  primary key(user_id,item_id)
);
alter table public.user_boats add column equipment jsonb not null default '{}';
alter table public.voyages add column boat_equipment jsonb not null default '{}';
alter table public.voyages add column course_themes jsonb not null default '[]';
alter table public.voyage_stops add column district_id text references public.regions(id);
alter table public.voyage_journals add column published_at timestamptz;
update public.voyage_journals j set published_at=v.finished_at from public.voyages v where v.id=j.voyage_id and j.published;
create index daylog_journals_feed on public.voyage_journals(published_at desc,voyage_id desc) where published;

create table public.region_stamps (
  region_id text primary key references public.regions(id)
);
insert into public.region_stamps select id from public.regions where kind='district' and parent_id='1100000000';
create table public.user_region_stamps (
  user_id uuid references auth.users(id) on delete cascade,
  region_id text references public.region_stamps,
  voyage_id uuid references public.voyages on delete set null,
  acquired_at timestamptz not null,
  primary key(user_id,region_id)
);
create table public.achievements (
  id text primary key, name text not null, criterion text not null, threshold integer not null check(threshold>0)
);
create table public.user_achievements (
  user_id uuid references auth.users(id) on delete cascade, achievement_id text references public.achievements,
  acquired_at timestamptz not null default now(), primary key(user_id,achievement_id)
);
create table public.achievement_rewards (
  achievement_id text references public.achievements, item_id text references public.boat_items,
  primary key(achievement_id,item_id)
);

insert into public.boat_items(id,slot,name,basic,presets) values
 ('ocean','preset','오션',true,'{}'),('cloud','preset','클라우드',true,'{}'),
 ('classic','preset','클래식',false,'{}'),('blossom','preset','블라썸',false,'{}'),
 ('midnight','preset','미드나잇',false,'{}'),('forest','preset','포레스트',false,'{}'),
 ('golden','preset','골든 보이저',false,'{}'),
 ('hull-standard','hull','기본 선체',true,'{}'),('hull-long','hull','긴 선체',false,'{classic,forest,ocean,cloud}'),
 ('hull-ocean','hull_color','오션 블루',true,'{}'),('hull-ivory','hull_color','아이보리',true,'{}'),
 ('sail-classic','sail','삼각 돛',true,'{}'),('sail-curved','sail','곡선 돛',false,'{}'),
 ('sail-white','sail_color','클라우드 화이트',true,'{}'),('sail-sky','sail_color','스카이 블루',true,'{}'),
 ('flag-gold','flag','골드 깃발',true,'{}'),('flag-star','flag','별 깃발',false,'{}'),
 ('ornament-none','ornament','장식 없음',true,'{}'),('ornament-lantern','ornament','황금 등불',false,'{classic,forest,golden}');
insert into public.achievements values
 ('first','첫 출항','첫 전체 완주',1),('discover','새로운 발견','첫 공개 코스 제작',1),
 ('memory','추억 수집가','완료 항해에서 사진 30장',30),('explorer','서울 탐험가','서로 다른 서울 자치구 5곳',5),
 ('veteran','베테랑 항해사','전체 완주 10회',10),('romantic','낭만 항해사','서로 다른 데이트 코스 5개 완주',5),
 ('pioneer','항로 개척자','다른 사용자 10명이 내 공개 코스 완주',10),('master','서울 마스터','서울 25개 자치구 탐험',25);
insert into public.achievement_rewards values
 ('first','classic'),('discover','hull-long'),('memory','sail-curved'),('explorer','forest'),('veteran','midnight'),
 ('romantic','blossom'),('pioneer','flag-star'),('master','golden'),('master','ornament-lantern');

create table public.user_follows (
  follower uuid references auth.users(id) on delete cascade,
  followed uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(follower,followed), check(follower<>followed)
);
create index daylog_follows_target on public.user_follows(followed,follower);
create table public.user_blocks (
  blocker uuid references auth.users(id) on delete cascade,
  blocked uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(blocker,blocked), check(blocker<>blocked)
);
create index daylog_blocks_target on public.user_blocks(blocked,blocker);
create table public.journal_reactions (
  user_id uuid references auth.users(id) on delete cascade,
  journal_id uuid references public.voyage_journals on delete cascade,
  kind text check(kind in ('like','bookmark')),
  primary key(user_id,journal_id,kind)
);
create index daylog_journal_reactions_target on public.journal_reactions(journal_id,kind);
create table public.journal_comments (
  id uuid primary key, journal_id uuid not null references public.voyage_journals on delete cascade,
  author uuid not null references auth.users(id) on delete cascade, body text not null check(length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(), modified_at timestamptz
);
create index daylog_journal_comments_target on public.journal_comments(journal_id,created_at,id);
create table public.notification_preferences (
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null, enabled boolean not null, primary key(user_id,kind)
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(), recipient uuid not null references auth.users(id) on delete cascade,
  actor uuid references auth.users(id) on delete cascade, kind text not null, event_key text not null,
  target uuid, created_at timestamptz not null default now(), read_at timestamptz,
  unique(recipient,kind,event_key)
);
create index daylog_notifications_inbox on public.notifications(recipient,created_at desc,id);
create table public.content_reports (
  id uuid primary key default gen_random_uuid(), reporter uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('course','journal','comment','profile')), target uuid not null,
  reason text not null check(reason in ('spam','abuse','privacy','other')), detail text not null default '' check(length(detail)<=500),
  status text not null default 'open' check(status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(), unique(reporter,kind,target)
);
create index daylog_reports_queue on public.content_reports(status,created_at,id);
create table public.community_rate_limits (
  user_id uuid references auth.users(id) on delete cascade, kind text, minute bigint not null, count integer not null,
  primary key(user_id,kind)
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('daylog-explorer-avatars','daylog-explorer-avatars',false,2097152,array['image/webp']);
create policy daylog_no_direct_community_photos on storage.objects as restrictive for all to anon,authenticated
using (bucket_id not in ('daylog-explorer-avatars','daylog-voyage-photos'))
with check (bucket_id not in ('daylog-explorer-avatars','daylog-voyage-photos'));

do $$
declare name text;
begin
  foreach name in array array['explorer_profiles','boat_items','user_boat_items','region_stamps','user_region_stamps','achievements',
    'user_achievements','achievement_rewards','user_follows','user_blocks','journal_reactions','journal_comments',
    'notification_preferences','notifications','content_reports','community_rate_limits']
  loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public,anon,authenticated',name);
  end loop;
end;
$$;

create function public.daylog_blocked(p_left uuid,p_right uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_left is not null and p_right is not null and exists(
   select 1 from public.user_blocks where (blocker=p_left and blocked=p_right) or (blocker=p_right and blocked=p_left));
$$;
create function public.daylog_community_rate(p_kind text,p_limit integer) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare window_minute bigint := floor(extract(epoch from clock_timestamp())/60);
declare hits integer;
begin
 if uid is null then raise exception 'login required' using errcode='42501'; end if;
 insert into public.community_rate_limits as r values(uid,p_kind,window_minute,1)
 on conflict(user_id,kind) do update set minute=excluded.minute,count=case when r.minute=excluded.minute then r.count+1 else 1 end
 returning count into hits;
 if hits>p_limit then raise exception 'too many requests' using errcode='PT429'; end if;
end;
$$;
create function public.daylog_pair_lock(p_left uuid,p_right uuid) returns void
language sql set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended(least(p_left,p_right)::text || greatest(p_left,p_right)::text,4104));
$$;
create function public.daylog_notification_types() returns text[]
language sql immutable set search_path='' as $$
 select array['follow','course_like','course_full','journal_like','comment','achievement','item','stamp'];
$$;
create function public.daylog_notify(p_recipient uuid,p_actor uuid,p_kind text,p_key text,p_target uuid default null) returns void
language sql security definer set search_path='' as $$
 insert into public.notifications(recipient,actor,kind,event_key,target)
 select p_recipient,p_actor,p_kind,p_key,p_target
 where p_recipient is not null and p_recipient is distinct from p_actor and not public.daylog_blocked(p_recipient,p_actor)
   and coalesce((select enabled from public.notification_preferences where user_id=p_recipient and kind=p_kind),true)
 on conflict(recipient,kind,event_key) do nothing;
$$;

-- Require an explicit Seoul address followed by a known district. A chosen course region or arbitrary coordinate is insufficient.
create function public.daylog_stop_district(p_address text) returns text
language sql stable security definer set search_path='' as $$
 select r.id from public.regions r join public.region_stamps s on s.region_id=r.id
 where r.name=(regexp_match(btrim(p_address),'^서울(?:특별시|시)?[[:space:]]+([가-힣]+구)(?:[[:space:],]|$)'))[1];
$$;

create function public.daylog_capture_equipment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select equipment into new.boat_equipment from public.user_boats where user_id=new.user_id;
 new.course_themes := coalesce((select snapshot->'themes' from public.course_versions where course_id=new.course_id and revision=new.course_revision),'[]');
 return new;
end;
$$;
create trigger daylog_voyage_equipment before insert on public.voyages for each row execute function public.daylog_capture_equipment();
update public.voyages v set course_themes=coalesce(cv.snapshot->'themes','[]')
 from public.course_versions cv where cv.course_id=v.course_id and cv.revision=v.course_revision;

create function public.daylog_capture_district() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 new.district_id := public.daylog_stop_district(new.place->>'address');
 return new;
end;
$$;
create trigger daylog_voyage_district before insert on public.voyage_stops for each row execute function public.daylog_capture_district();
update public.voyage_stops set district_id=public.daylog_stop_district(place->>'address') where district_id is null;

create function public.daylog_journal_date() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.published and not old.published then new.published_at:=now(); end if;
 return new;
end;
$$;
create trigger daylog_journal_publication_date before update of published on public.voyage_journals
for each row execute function public.daylog_journal_date();

create function public.daylog_achievement_progress(p_user uuid,p_id text) returns bigint
language sql stable security definer set search_path='' as $$
 select case p_id
  when 'discover' then (select count(*) from public.courses where author_id=p_user and live_revision is not null)
  when 'memory' then (select count(*) from public.voyage_photos p join public.voyages v on v.id=p.voyage_id
    where p.user_id=p_user and v.status='completed' and p.status='ready')
  when 'explorer' then (select count(*) from public.user_region_stamps where user_id=p_user)
  when 'master' then (select count(*) from public.user_region_stamps where user_id=p_user)
  when 'romantic' then (select count(distinct course_id) from public.voyages where user_id=p_user and outcome='full' and course_themes ? 'date')
  when 'pioneer' then (select count(distinct v.user_id) from public.voyages v join public.courses c on c.id=v.course_id
    where c.author_id=p_user and v.user_id<>p_user and v.outcome='full' and v.course_revision is not null
      and c.status='published' and c.published_at<=now() and not public.daylog_blocked(p_user,v.user_id))
  else (select count(*) from public.voyages where user_id=p_user and outcome='full') end;
$$;

create function public.daylog_award(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare x record;
begin
 if p_user is null then return; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,4105));
 insert into public.user_boat_items(user_id,item_id,reason)
   select p_user,id,'기본 지급' from public.boat_items where basic on conflict do nothing;
 for x in
   insert into public.user_region_stamps(user_id,region_id,voyage_id,acquired_at)
   select distinct on(s.district_id) p_user,s.district_id,v.id,v.finished_at from public.voyages v
   join public.voyage_stops s on s.voyage_id=v.id
   where v.user_id=p_user and v.status='completed' and s.status='visited' and s.district_id is not null
   order by s.district_id,v.finished_at,v.id on conflict do nothing returning region_id,voyage_id
 loop
   perform public.daylog_notify(p_user,null,'stamp',x.region_id,x.voyage_id);
 end loop;
 for x in
   insert into public.user_achievements(user_id,achievement_id)
   select p_user,a.id from public.achievements a
   where not exists(select 1 from public.user_achievements u where u.user_id=p_user and u.achievement_id=a.id)
     and public.daylog_achievement_progress(p_user,a.id)>=a.threshold
   on conflict do nothing returning achievement_id
 loop
   perform public.daylog_notify(p_user,null,'achievement',x.achievement_id);
 end loop;
 for x in
   insert into public.user_boat_items(user_id,item_id,reason)
   select p_user,r.item_id,a.name from public.achievement_rewards r join public.user_achievements u on u.achievement_id=r.achievement_id
   join public.achievements a on a.id=r.achievement_id where u.user_id=p_user
   on conflict do nothing returning item_id
 loop
   perform public.daylog_notify(p_user,null,'item',x.item_id);
 end loop;
end;
$$;

create function public.daylog_course_like_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_notify((select author_id from public.courses where id=new.course_id),new.user_id,'course_like',new.course_id::text || new.user_id::text,new.course_id);
 return new;
end;
$$;
create trigger daylog_course_like_notice after insert on public.course_likes for each row execute function public.daylog_course_like_notice();

create function public.daylog_first_course_award() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.live_revision is null and new.live_revision is not null then perform public.daylog_award(new.author_id); end if;
 return new;
end;
$$;
create trigger daylog_first_course_award after update of live_revision on public.courses for each row execute function public.daylog_first_course_award();

create function public.daylog_completion_awards() returns trigger
language plpgsql security definer set search_path='' as $$
declare creator uuid;
declare participant uuid;
begin
 if new.status='completed' and old.status<>'completed' then
   if new.outcome='full' and new.course_revision is not null then
     select c.author_id into creator from public.courses c
       where c.id=new.course_id and c.status='published' and c.published_at<=now()
         and not public.daylog_blocked(c.author_id,new.user_id);
   end if;
   -- Lock affected accounts in UUID order even when two creators complete each other's courses.
   for participant in select distinct uid from unnest(array[new.user_id,creator]) uid where uid is not null order by uid
   loop
     perform public.daylog_award(participant);
   end loop;
   if creator is not null then
     perform public.daylog_notify(creator,new.user_id,'course_full',new.id::text,new.course_id);
   end if;
 end if;
 return new;
end;
$$;
create trigger daylog_completion_awards after update of status on public.voyages for each row execute function public.daylog_completion_awards();

create function public.daylog_community_account() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
 if uid is null then raise exception 'login required' using errcode='42501'; end if;
 perform public.daylog_ensure_boat();
 insert into public.explorer_profiles(user_id) values(uid) on conflict do nothing;
 perform public.daylog_award(uid);
 return jsonb_build_object(
  'profile',(select jsonb_build_object('id',public_id,'nickname',nickname,'introduction',introduction,'visible',visible,'showCollection',show_collection,'avatar',avatar) from public.explorer_profiles where user_id=uid),
  'boat',(select jsonb_build_object('name',name,'design',design,'equipment',equipment) from public.user_boats where user_id=uid),
  'items',(select jsonb_agg(jsonb_build_object('id',i.id,'slot',i.slot,'name',i.name,'presets',i.presets,'owned',u.item_id is not null,
    'acquiredAt',u.acquired_at,'reason',coalesce(u.reason,case when i.basic then '기본 지급' else
      (select string_agg(a.name,' · ' order by a.name) from public.achievement_rewards r join public.achievements a on a.id=r.achievement_id where r.item_id=i.id) end))
      order by case i.id when 'ocean' then 0 when 'cloud' then 1 when 'classic' then 2 when 'blossom' then 3 when 'midnight' then 4 when 'forest' then 5 when 'golden' then 6 else 7 end,i.id)
      from public.boat_items i left join public.user_boat_items u on u.item_id=i.id and u.user_id=uid),
  'achievements',(select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'criterion',a.criterion,'threshold',a.threshold,
    'progress',public.daylog_achievement_progress(uid,a.id),'acquiredAt',u.acquired_at,
    'rewards',coalesce((select jsonb_agg(i.name order by i.name) from public.achievement_rewards r join public.boat_items i on i.id=r.item_id where r.achievement_id=a.id),'[]'))
      order by a.threshold,a.id) from public.achievements a left join public.user_achievements u on u.achievement_id=a.id and u.user_id=uid),
  'stamps',(select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'acquiredAt',u.acquired_at,'voyageId',u.voyage_id) order by r.id)
    from public.region_stamps s join public.regions r on r.id=s.region_id left join public.user_region_stamps u on u.region_id=s.region_id and u.user_id=uid)
 );
end;
$$;

create function public.daylog_equipment_save(p_name text,p_equipment jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare preset text;
begin
 perform public.daylog_community_rate('equipment',20);
 if p_name is null or length(btrim(p_name)) not between 1 and 40 or jsonb_typeof(p_equipment) is distinct from 'object'
   or octet_length(p_equipment::text)>2500 then raise exception 'invalid equipment' using errcode='22023'; end if;
 perform public.daylog_ensure_boat();
 perform public.daylog_award(uid);
 select coalesce(p_equipment->>'preset',case when design='white' then 'cloud' else 'ocean' end) into preset
   from public.user_boats where user_id=uid for update;
 if exists(select 1 from jsonb_each_text(p_equipment) e
   where not exists(select 1 from public.boat_items i join public.user_boat_items u on u.item_id=i.id and u.user_id=uid
     where e.key=i.slot and e.value=i.id and (cardinality(i.presets)=0 or preset=any(i.presets))))
   then raise exception 'item unavailable' using errcode='22023'; end if;
 update public.user_boats set name=btrim(p_name),equipment=p_equipment,design=case when preset='cloud' then 'white' else 'ocean' end where user_id=uid;
 return public.daylog_community_account();
end;
$$;

create function public.daylog_public_person(p_user uuid,p_viewer uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('id',public_id,'nickname',nickname,'avatar',avatar)
   from public.explorer_profiles where user_id=p_user and visible and not public.daylog_blocked(p_user,p_viewer)),
   jsonb_build_object('nickname','DAYLOG 탐험가'));
$$;

create function public.daylog_profile_save(p_name text,p_intro text,p_visible boolean,p_stamps boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_community_rate('profile',15);
 if p_name is null or length(btrim(p_name)) not between 1 and 35 or p_intro is null or length(p_intro)>500 or p_visible is null or p_stamps is null
   then raise exception 'invalid profile' using errcode='22023'; end if;
 insert into public.explorer_profiles(user_id,nickname,introduction,visible,show_collection) values(auth.uid(),btrim(p_name),p_intro,p_visible,p_stamps)
 on conflict(user_id) do update set nickname=excluded.nickname,introduction=excluded.introduction,
   visible=excluded.visible,show_collection=excluded.show_collection;
 return public.daylog_community_account();
end;
$$;

create function public.daylog_profile(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.daylog_public_person(p.user_id,auth.uid()) || jsonb_build_object(
   'introduction',p.introduction,'own',p.user_id=auth.uid(),
   'boat',jsonb_build_object('name',b.name,'design',b.design,'equipment',b.equipment),
   'full',(select count(*) from public.voyages v join public.voyage_journals j on j.voyage_id=v.id
     where v.user_id=p.user_id and v.outcome='full' and j.published),
   'followers',(select count(*) from public.user_follows f join public.explorer_profiles u on u.user_id=f.follower and u.visible
     where f.followed=p.user_id and not public.daylog_blocked(f.follower,auth.uid())),
   'following',(select count(*) from public.user_follows f join public.explorer_profiles u on u.user_id=f.followed and u.visible
     where f.follower=p.user_id and not public.daylog_blocked(f.followed,auth.uid())),
   'followed',exists(select 1 from public.user_follows where follower=auth.uid() and followed=p.user_id),
   'courses',coalesce((select jsonb_agg(jsonb_build_object('slug',c.slug,'title',c.title)) from
       (select slug,title from public.courses where author_id=p.user_id and status='published' and published_at<=now() order by published_at desc limit 12) c),'[]'),
   'journals',coalesce((select jsonb_agg(jsonb_build_object('id',j.voyage_id,'title',j.title,'cover',j.cover_id)) from
       (select j.* from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
        where v.user_id=p.user_id and j.published order by j.published_at desc limit 12) j),'[]'),
   'stamps',case when p.show_collection then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.id)
       from public.user_region_stamps u join public.regions r on r.id=u.region_id where u.user_id=p.user_id),'[]') end)
 from public.explorer_profiles p left join public.user_boats b on b.user_id=p.user_id
 where p.public_id=p_id and p.visible and not public.daylog_blocked(p.user_id,auth.uid());
$$;

create function public.daylog_profile_relations(p_id uuid,p_inbound boolean,p_offset integer default 0) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select public.daylog_public_person(other.user_id,auth.uid())
 from public.explorer_profiles p
 join public.user_follows f on case when p_inbound then f.followed=p.user_id else f.follower=p.user_id end
 join public.explorer_profiles other on other.user_id=case when p_inbound then f.follower else f.followed end
 where p.public_id=p_id and p.visible and other.visible
   and not public.daylog_blocked(p.user_id,auth.uid()) and not public.daylog_blocked(other.user_id,auth.uid())
 order by f.created_at desc,other.public_id offset greatest(0,least(p_offset,10000)) limit 13;
$$;

create function public.daylog_follow(p_id uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare owner uuid;
begin
 perform public.daylog_community_rate('follow',35);
 select user_id into owner from public.explorer_profiles where public_id=p_id and visible;
 if owner is null or p_active is null then raise exception 'profile not found' using errcode='P0002'; end if;
 if owner=uid then raise exception 'self follow' using errcode='22023'; end if;
 perform public.daylog_pair_lock(uid,owner);
 if public.daylog_blocked(uid,owner) then raise exception 'profile not found' using errcode='P0002'; end if;
 if p_active then
   insert into public.user_follows(follower,followed) values(uid,owner) on conflict do nothing;
   if found then perform public.daylog_notify(owner,uid,'follow',uid::text); end if;
 else
   delete from public.user_follows where follower=uid and followed=owner;
 end if;
 return p_active;
end;
$$;

create function public.daylog_block(p_id uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare other uuid;
begin
 perform public.daylog_community_rate('block',25);
 select user_id into other from public.explorer_profiles p where public_id=p_id
   and (p.visible or exists(select 1 from public.user_blocks b where b.blocker=uid and b.blocked=p.user_id));
 if other is null or other=uid or p_active is null then raise exception 'invalid block' using errcode='22023'; end if;
 perform public.daylog_pair_lock(uid,other);
 if p_active then
   insert into public.user_blocks(blocker,blocked) values(uid,other) on conflict do nothing;
   delete from public.user_follows where (follower=uid and followed=other) or (follower=other and followed=uid);
 else delete from public.user_blocks where blocker=uid and blocked=other;
 end if;
 return p_active;
end;
$$;
create function public.daylog_block_list() returns setof jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.public_id,'nickname',case when p.visible then p.nickname else '비공개 프로필' end)
 from public.user_blocks b join public.explorer_profiles p on p.user_id=b.blocked where b.blocker=auth.uid() order by b.created_at desc;
$$;

create function public.daylog_avatar_upload_allowed() returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_community_rate('avatar',8);
 return true;
end;
$$;

create function public.daylog_avatar_swap(p_user uuid,p_file uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare old_file uuid;
begin
 if not exists(select 1 from storage.objects where bucket_id='daylog-explorer-avatars' and name=p_user::text || '/' || p_file::text || '.webp')
   then raise exception 'avatar missing' using errcode='22023'; end if;
 insert into public.explorer_profiles(user_id) values(p_user) on conflict do nothing;
 select avatar into old_file from public.explorer_profiles where user_id=p_user for update;
 update public.explorer_profiles set avatar=p_file where user_id=p_user;
 return old_file;
end;
$$;
create function public.daylog_avatar_path(p_id uuid,p_file uuid,p_viewer uuid) returns text
language sql stable security definer set search_path='' as $$
 select user_id::text || '/' || avatar::text || '.webp' from public.explorer_profiles
 where public_id=p_id and avatar=p_file and (user_id=p_viewer or (visible and not public.daylog_blocked(user_id,p_viewer)));
$$;

create function public.daylog_journal_owner(p_id uuid,p_viewer uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select v.user_id from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
 where j.voyage_id=p_id and j.published and v.status='completed' and not public.daylog_blocked(v.user_id,p_viewer);
$$;
create function public.daylog_journal_counters(p_id uuid,p_viewer uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('likes',(select count(*) from public.journal_reactions where journal_id=p_id and kind='like' and not public.daylog_blocked(user_id,p_viewer)),
   'comments',(select count(*) from public.journal_comments where journal_id=p_id and not public.daylog_blocked(author,p_viewer)),
   'liked',exists(select 1 from public.journal_reactions where journal_id=p_id and user_id=p_viewer and kind='like'),
   'saved',exists(select 1 from public.journal_reactions where journal_id=p_id and user_id=p_viewer and kind='bookmark'));
$$;
create function public.daylog_community_feed(p_mode text default 'recommended',p_region text default null,p_theme text default null,p_offset integer default 0)
returns setof jsonb language sql stable security definer set search_path='' as $$
 with candidates as materialized (
   select j.voyage_id,j.title,j.introduction,j.cover_id,j.published_at
   from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
 where j.published and v.status='completed' and not public.daylog_blocked(v.user_id,auth.uid())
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

create function public.daylog_journal_social(p_id uuid,p_offset integer default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.daylog_journal_counters(p_id,auth.uid()) || jsonb_build_object('author',public.daylog_public_person(owner,auth.uid()),'own',owner=auth.uid(),
   'commentsList',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'body',x.body,'date',x.created_at,
    'edited',x.modified_at is not null,'own',x.author=auth.uid(),'author',public.daylog_public_person(x.author,auth.uid())) order by x.created_at,x.id)
    from (select * from public.journal_comments where journal_id=p_id and not public.daylog_blocked(author,auth.uid())
       order by created_at,id offset greatest(0,least(p_offset,10000)) limit 21) x),'[]'))
 from (select public.daylog_journal_owner(p_id,auth.uid()) as owner) a where owner is not null;
$$;

create function public.daylog_journal_react(p_id uuid,p_kind text,p_active boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare owner uuid;
begin
 perform public.daylog_community_rate('reaction',40);
 if p_kind is null or p_kind not in ('like','bookmark') or p_active is null then raise exception 'invalid reaction' using errcode='22023'; end if;
 select v.user_id into owner from public.voyage_journals j join public.voyages v on v.id=j.voyage_id where j.voyage_id=p_id;
 if owner is null then raise exception 'journal not found' using errcode='P0002'; end if;
 perform public.daylog_pair_lock(uid,owner);
 perform 1 from public.voyage_journals where voyage_id=p_id and published and not public.daylog_blocked(owner,uid) for share;
 if not found then raise exception 'journal not found' using errcode='P0002'; end if;
 if p_active then
   insert into public.journal_reactions values(uid,p_id,p_kind) on conflict do nothing;
   if found and p_kind='like' then perform public.daylog_notify(owner,uid,'journal_like',p_id::text || uid::text,p_id); end if;
 else delete from public.journal_reactions where user_id=uid and journal_id=p_id and kind=p_kind;
 end if;
 return public.daylog_journal_counters(p_id,uid);
end;
$$;

create function public.daylog_journal_comment(p_id uuid,p_comment uuid,p_action text,p_body text default '') returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
declare owner uuid;
begin
 perform public.daylog_community_rate('comment',12);
 if p_comment is null or p_action is null or p_action not in ('create','edit','delete') or p_body is null
    or (p_action<>'delete' and length(btrim(p_body)) not between 1 and 500)
     then raise exception 'invalid comment' using errcode='22023'; end if;
 if p_action='delete' then
   delete from public.journal_comments where id=p_comment and journal_id=p_id and author=uid;
   return found;
 end if;
 select v.user_id into owner from public.voyage_journals j join public.voyages v on v.id=j.voyage_id where j.voyage_id=p_id;
 if owner is null then raise exception 'journal not found' using errcode='P0002'; end if;
 perform public.daylog_pair_lock(uid,owner);
 perform 1 from public.voyage_journals where voyage_id=p_id and published and not public.daylog_blocked(owner,uid) for share;
 if not found then raise exception 'journal not found' using errcode='P0002'; end if;
 if p_action='create' then
   insert into public.journal_comments(id,journal_id,author,body) values(p_comment,p_id,uid,btrim(p_body)) on conflict do nothing;
   if found then perform public.daylog_notify(owner,uid,'comment',p_comment::text,p_id); end if;
   if not exists(select 1 from public.journal_comments where id=p_comment and journal_id=p_id and author=uid)
     then raise exception 'comment not found' using errcode='P0002'; end if;
 else
   update public.journal_comments set body=btrim(p_body),modified_at=now() where id=p_comment and journal_id=p_id and author=uid;
   if not found then raise exception 'comment not found' using errcode='P0002'; end if;
 end if;
 return true;
end;
$$;

create function public.daylog_inbox(p_offset integer default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 with visible as (
   select n.*,case when n.kind in ('journal_like','comment') then '/journals/'||n.target
     when n.kind in ('course_like','course_full') then
       (select case when c.status='published' and c.published_at<=now() then '/courses/' || c.slug else '/my-log?tab=created' end from public.courses c where id=n.target)
     when n.kind='stamp' then '/collection?tab=stamps'
     when n.kind='achievement' then '/collection?tab=achievements'
     when n.kind='item' then '/shipyard'
     when n.kind='follow' then (select '/explorers/'||public_id from public.explorer_profiles where user_id=n.actor and visible) end as href
   from public.notifications n where n.recipient=auth.uid() and not public.daylog_blocked(n.recipient,n.actor)
     and coalesce((select enabled from public.notification_preferences where user_id=n.recipient and kind=n.kind),true)
     and (n.kind not in ('journal_like','comment') or public.daylog_journal_owner(n.target,auth.uid()) is not null)
     and (n.kind<>'comment' or exists(select 1 from public.journal_comments where id::text=n.event_key))
 )
 select jsonb_build_object('unread',(select count(*) from visible where read_at is null),'entries',
   coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'type',x.kind,'when',x.created_at,'read',x.read_at is not null,'href',x.href,
      'actor',case when x.actor is not null then public.daylog_public_person(x.actor,auth.uid())->>'nickname' end,
      'subject',case x.kind when 'item' then (select name from public.boat_items where id=x.event_key)
        when 'stamp' then (select name from public.regions where id=x.event_key)
        when 'achievement' then (select name from public.achievements where id=x.event_key) end)
      order by x.created_at desc,x.id) from (select * from visible order by created_at desc,id offset greatest(0,least(10000,p_offset)) limit 21) x),'[]'),
   'preferences',(select jsonb_object_agg(t,coalesce(p.enabled,true)) from unnest(public.daylog_notification_types()) t
     left join public.notification_preferences p on p.user_id=auth.uid() and p.kind=t));
$$;
create function public.daylog_inbox_read(p_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_community_rate('read-notice',60);
 update public.notifications set read_at=now() where recipient=auth.uid() and read_at is null and (p_id is null or id=p_id);
 return true;
end;
$$;
create function public.daylog_inbox_preference(p_kind text,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_community_rate('notice-pref',25);
 if p_kind is null or not (p_kind=any(public.daylog_notification_types())) or p_enabled is null then raise exception 'invalid type' using errcode='22023'; end if;
 insert into public.notification_preferences values(auth.uid(),p_kind,p_enabled) on conflict(user_id,kind) do update set enabled=excluded.enabled;
 return p_enabled;
end;
$$;

create function public.daylog_report(p_kind text,p_target uuid,p_reason text,p_detail text) returns boolean
language plpgsql security definer set search_path='' as $$
declare owner uuid;
begin
 perform public.daylog_community_rate('report',6);
 if p_kind is null or p_reason is null or p_reason not in ('spam','abuse','privacy','other') or p_detail is null or length(p_detail)>500
   then raise exception 'invalid report' using errcode='22023'; end if;
 case p_kind
 when 'course' then select author_id into owner from public.courses where id=p_target and status='published' and published_at<=now();
 when 'journal' then owner:=public.daylog_journal_owner(p_target,auth.uid());
 when 'comment' then select author into owner from public.journal_comments where id=p_target and public.daylog_journal_owner(journal_id,auth.uid()) is not null;
 when 'profile' then select user_id into owner from public.explorer_profiles where public_id=p_target and visible;
 else raise exception 'invalid type' using errcode='22023';
 end case;
 if owner is null or owner=auth.uid() or public.daylog_blocked(owner,auth.uid()) then raise exception 'target not found' using errcode='P0002'; end if;
 insert into public.content_reports(reporter,kind,target,reason,detail) values(auth.uid(),p_kind,p_target,p_reason,btrim(p_detail))
 on conflict(reporter,kind,target) do nothing;
 return true;
end;
$$;
create function public.daylog_admin_reports(p_offset integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.is_seoul_event_admin(),false) then raise exception 'admin only' using errcode='42501'; end if;
 return query select jsonb_build_object('id',r.id,'kind',r.kind,'target',r.target,'reason',r.reason,
   'detail',r.detail,'status',r.status,'createdAt',r.created_at,'content',
   case r.kind
    when 'course' then (select jsonb_build_object('label',c.title,'href','/courses/'||c.slug) from public.courses c
      where c.id=r.target and c.status='published' and c.published_at<=now())
    when 'journal' then (select jsonb_build_object('label',j.title,'href','/journals/'||j.voyage_id) from public.voyage_journals j
      where j.voyage_id=r.target and j.published)
    when 'comment' then (select jsonb_build_object('label',left(c.body,160),'href','/journals/'||c.journal_id||'#journal-social')
      from public.journal_comments c join public.voyage_journals j on j.voyage_id=c.journal_id and j.published where c.id=r.target)
    when 'profile' then (select jsonb_build_object('label',p.nickname,'href','/explorers/'||p.public_id)
      from public.explorer_profiles p where p.public_id=r.target and p.visible) end)
 from (select * from public.content_reports order by (status='open') desc,created_at desc,id
   offset greatest(0,least(10000,p_offset)) limit 31) r;
end;
$$;
create function public.daylog_admin_report_status(p_id uuid,p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.is_seoul_event_admin(),false) then raise exception 'admin only' using errcode='42501'; end if;
 if p_status is null or p_status not in ('open','reviewed','dismissed') then raise exception 'invalid status' using errcode='22023'; end if;
 update public.content_reports set status=p_status where id=p_id;
 return found;
end;
$$;


create or replace function public.daylog_voyage_detail(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_voyage_summary(v.id) || jsonb_build_object(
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

create or replace function public.daylog_voyage_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.daylog_ensure_boat();
  return (select jsonb_build_object('boat',jsonb_build_object('name',name,'design',design,'equipment',equipment,'createdAt',created_at),
    'voyages',coalesce((select jsonb_agg(public.daylog_voyage_summary(id) order by started_at desc,id) from public.voyages where user_id=uid),'[]'),
    'started',(select count(*) from public.voyages where user_id=uid),
    'full',(select count(*) from public.voyages where user_id=uid and outcome='full'))
    from public.user_boats where user_id=uid);
end;
$$;

create or replace function public.daylog_public_journal(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',v.id,'title',j.title,'introduction',j.introduction,'cover',j.cover_id,
    'region',v.region_id,'date',(v.started_at at time zone 'Asia/Seoul')::date,'activeSeconds',v.active_seconds,'outcome',v.outcome,
    'courseTitle',v.title,'courseSlug',case when c.status='published' and c.published_at<=now() and not public.daylog_blocked(c.author_id,auth.uid()) then c.slug end,
    'boat',jsonb_build_object('name',v.boat_name,'design',v.boat_design,'equipment',v.boat_equipment), 'author',public.daylog_public_person(v.user_id,auth.uid()),
    'stops',(select jsonb_agg(jsonb_build_object('position',s.position,'name',s.place->>'name','status',s.status,'visitNote',s.note,
      'photos',coalesce((select jsonb_agg(p.id order by p.position,p.id) from public.voyage_photos p
        where p.voyage_id=v.id and p.stop_position=s.position and p.status='ready'),'[]'))
      order by s.visited_at nulls last,s.position) from public.voyage_stops s where s.voyage_id=v.id))
  from public.voyage_journals j join public.voyages v on v.id=j.voyage_id
    join public.courses c on c.id=v.course_id
  where j.voyage_id=p_id and j.published and v.status='completed' and not public.daylog_blocked(v.user_id,auth.uid());
$$;

create or replace function public.daylog_public_courses(p_slug text default null) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.daylog_course_content(c.id,true) || jsonb_build_object(
    'likes',(select count(*) from public.course_likes where course_id=c.id),
    'bookmarks',(select count(*) from public.course_bookmarks where course_id=c.id),
    'completions',(select count(*) from public.voyages v where v.course_id=c.id and v.outcome='full' and v.course_revision is not null))
  from public.courses c where c.status='published' and c.published_at<=now() and not public.daylog_blocked(c.author_id,auth.uid()) and (p_slug is null or c.slug=p_slug)
  order by c.published_at desc,c.id;
$$;

create or replace function public.daylog_voyage_start(p_id uuid,p_course uuid,p_date date default null) returns jsonb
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
    and ((status='published' and published_at <= now()) or author_id=uid) and not public.daylog_blocked(author_id,uid) for share;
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

create or replace function public.daylog_record_schedule(p_user uuid, p_slug text, p_date date, p_revision integer, p_travel integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  c public.courses%rowtype;
  travel integer;
begin
  if p_user is null then raise exception 'login required' using errcode = '42501'; end if;
  if p_date is null or p_date < date '1900-01-01' or p_date > date '9999-12-31' then
    raise exception 'invalid date' using errcode = '22023';
  end if;
  select * into c from public.courses where slug = p_slug and status = 'published' and published_at <= now() and not public.daylog_blocked(author_id,p_user) for share;
  if not found then raise exception 'course not found' using errcode = 'P0002'; end if;
  if p_revision = c.live_revision and p_travel between 0 and 1440 then travel := p_travel; end if;
  insert into public.scheduled_courses(user_id, course_id, schedule_date, snapshot)
    values (p_user, c.id, p_date, jsonb_build_object('slug', c.slug, 'title', c.title, 'revision', c.live_revision,
      'duration', case when travel is null then c.duration_minutes else coalesce(c.duration_minutes,0) + travel end))
    on conflict do nothing;
  return found;
end;
$$;

create or replace function public.daylog_react(p_slug text, p_type text, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cid uuid;
begin
  if uid is null then raise exception 'login required' using errcode = '42501'; end if;
  select id into cid from public.courses where slug = p_slug and status = 'published' and published_at <= now() and not public.daylog_blocked(author_id,uid) for share;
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

create function public.daylog_course_author_visible(p_author uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not public.daylog_blocked(p_author,auth.uid());
$$;
drop policy daylog_courses_read on public.courses;
create policy daylog_courses_read on public.courses for select to anon,authenticated using (
  (status='published' and published_at<=now() and public.daylog_course_author_visible(author_id)) or author_id=(select auth.uid())
);

-- Account photo limits stay at 100 photos and 100 MiB, but can be adjusted later without replacing the function.
create table public.daylog_settings (
  key text primary key check (key in ('voyage_photo_count','voyage_photo_bytes')),
  value bigint not null check (value > 0)
);
alter table public.daylog_settings enable row level security;
revoke all on public.daylog_settings from public,anon,authenticated;
insert into public.daylog_settings values ('voyage_photo_count',100),('voyage_photo_bytes',104857600);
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

revoke all on function public.daylog_blocked(uuid,uuid),public.daylog_community_rate(text,integer),
 public.daylog_pair_lock(uuid,uuid),public.daylog_notification_types(),public.daylog_notify(uuid,uuid,text,text,uuid),
 public.daylog_stop_district(text),public.daylog_capture_equipment(),public.daylog_capture_district(),public.daylog_journal_date(),
 public.daylog_achievement_progress(uuid,text),public.daylog_award(uuid),public.daylog_course_like_notice(),public.daylog_first_course_award(),public.daylog_completion_awards(),
 public.daylog_community_account(),public.daylog_equipment_save(text,jsonb),public.daylog_public_person(uuid,uuid),
 public.daylog_profile_save(text,text,boolean,boolean),public.daylog_profile(uuid),public.daylog_profile_relations(uuid,boolean,integer),
 public.daylog_follow(uuid,boolean),public.daylog_block(uuid,boolean),public.daylog_block_list(),public.daylog_avatar_swap(uuid,uuid),
 public.daylog_avatar_path(uuid,uuid,uuid),public.daylog_avatar_upload_allowed(),public.daylog_journal_owner(uuid,uuid),public.daylog_journal_counters(uuid,uuid),
 public.daylog_community_feed(text,text,text,integer),public.daylog_journal_social(uuid,integer),
 public.daylog_journal_react(uuid,text,boolean),public.daylog_journal_comment(uuid,uuid,text,text),
 public.daylog_inbox(integer),public.daylog_inbox_read(uuid),public.daylog_inbox_preference(text,boolean),public.daylog_report(text,uuid,text,text),
 public.daylog_admin_reports(integer),public.daylog_admin_report_status(uuid,text),public.daylog_course_author_visible(uuid)
 from public,anon,authenticated;
grant execute on function public.daylog_profile(uuid),public.daylog_profile_relations(uuid,boolean,integer),
 public.daylog_community_feed(text,text,text,integer),public.daylog_journal_social(uuid,integer),public.daylog_course_author_visible(uuid) to anon,authenticated;
grant execute on function public.daylog_community_account(),public.daylog_equipment_save(text,jsonb),public.daylog_profile_save(text,text,boolean,boolean),
 public.daylog_follow(uuid,boolean),public.daylog_block(uuid,boolean),public.daylog_block_list(),public.daylog_journal_react(uuid,text,boolean),
 public.daylog_journal_comment(uuid,uuid,text,text),public.daylog_inbox(integer),public.daylog_inbox_read(uuid),
 public.daylog_inbox_preference(text,boolean),public.daylog_report(text,uuid,text,text),public.daylog_avatar_upload_allowed(),public.daylog_admin_reports(integer),
 public.daylog_admin_report_status(uuid,text) to authenticated;
grant execute on function public.daylog_avatar_swap(uuid,uuid),public.daylog_avatar_path(uuid,uuid,uuid) to service_role;
commit;
