begin;

-- DAYLOG Phase 6: member experience. Apply after 20261201~20261205.
alter table public.explorer_profiles
  add column show_boat boolean not null default true,
  add column interests text[] not null default '{}',
  add column preferred_regions text[] not null default '{}',
  add column marketing_opt_in boolean not null default false,
  add column marketing_updated_at timestamptz,
  add column terms_agreed_at timestamptz,
  add column onboarded_at timestamptz,
  add constraint explorer_profiles_interests check (interests <@ array['date','solo','friends','fandom','dog','family']::text[]),
  add constraint explorer_profiles_regions check (cardinality(preferred_regions) <= 5);

-- Existing members never see the first-voyage onboarding. Their data is not changed otherwise.
insert into public.explorer_profiles(user_id,onboarded_at) select id,now() from auth.users
on conflict(user_id) do update set onboarded_at=coalesce(public.explorer_profiles.onboarded_at,now());
create index daylog_profiles_nickname on public.explorer_profiles(lower(btrim(nickname)));

-- Nicknames are unique ignoring case and surrounding spaces; the default '탐험가' may repeat.
create function public.daylog_nickname_taken(p_name text,p_except uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select btrim(coalesce(p_name,''))<>'탐험가' and exists(select 1 from public.explorer_profiles
    where lower(btrim(nickname))=lower(btrim(p_name)) and user_id is distinct from p_except);
$$;
create function public.daylog_nickname_guard(p_name text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(lower(btrim(coalesce(p_name,''))),4107));
  if public.daylog_nickname_taken(p_name,auth.uid()) then raise exception 'nickname taken' using errcode='23505'; end if;
end;
$$;
create function public.daylog_nickname_available(p_name text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  if p_name is null or length(btrim(p_name)) not between 2 and 20 then raise exception 'invalid nickname' using errcode='22023'; end if;
  return not public.daylog_nickname_taken(p_name,auth.uid());
end;
$$;

create or replace function public.daylog_profile_save(p_name text,p_intro text,p_visible boolean,p_stamps boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform public.daylog_community_rate('profile',15);
 if p_name is null or length(btrim(p_name)) not between 1 and 35 or p_intro is null or length(p_intro)>500 or p_visible is null or p_stamps is null
   then raise exception 'invalid profile' using errcode='22023'; end if;
 perform public.daylog_nickname_guard(p_name);
 insert into public.explorer_profiles(user_id,nickname,introduction,visible,show_collection) values(auth.uid(),btrim(p_name),p_intro,p_visible,p_stamps)
 on conflict(user_id) do update set nickname=excluded.nickname,introduction=excluded.introduction,
   visible=excluded.visible,show_collection=excluded.show_collection;
 return public.daylog_community_account();
end;
$$;

create or replace function public.daylog_profile(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.daylog_public_person(p.user_id,auth.uid()) || jsonb_build_object(
   'introduction',p.introduction,'own',p.user_id=auth.uid(),
   'boat',case when p.show_boat or p.user_id=auth.uid() then jsonb_build_object('name',b.name,'design',b.design,'equipment',b.equipment) end,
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

create function public.daylog_member_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required' using errcode='42501'; end if;
  perform public.daylog_ensure_boat();
  insert into public.explorer_profiles(user_id) values(uid) on conflict do nothing;
  return (select jsonb_build_object(
    'profileId',p.public_id,'nickname',p.nickname,'introduction',p.introduction,'avatar',p.avatar,
    'visible',p.visible,'showCollection',p.show_collection,'showBoat',p.show_boat,
    'interests',to_jsonb(p.interests),'regions',to_jsonb(p.preferred_regions),'marketing',p.marketing_opt_in,
    'termsAgreedAt',p.terms_agreed_at,'onboarded',p.onboarded_at is not null,
    'boat',(select jsonb_build_object('name',name,'design',design,'equipment',equipment) from public.user_boats where user_id=uid),
    'stats',jsonb_build_object(
      'fullVoyages',(select count(*) from public.voyages where user_id=uid and outcome='full'),
      'completedVoyages',(select count(*) from public.voyages where user_id=uid and status='completed'),
      'courses',(select count(*) from public.courses where author_id=uid and status<>'archived'),
      'publicCourses',(select count(*) from public.courses where author_id=uid and status='published'),
      'journals',(select count(*) from public.voyage_journals j join public.voyages v on v.id=j.voyage_id where v.user_id=uid and j.published),
      'followers',(select count(*) from public.user_follows where followed=uid),
      'following',(select count(*) from public.user_follows where follower=uid)))
    from public.explorer_profiles p where p.user_id=uid);
end;
$$;

create function public.daylog_member_valid_regions(p_regions text[]) returns boolean
language sql stable security definer set search_path='' as $$
  select p_regions is not null and cardinality(p_regions)<=5
    and not exists(select 1 from unnest(p_regions) r where not exists(select 1 from public.regions where id=r));
$$;

create function public.daylog_member_onboard(p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); v_name text; v_boat text; v_design text; v_interests text[]; v_regions text[];
begin
  perform public.daylog_community_rate('member',20);
  if jsonb_typeof(p_data) is distinct from 'object' or (p_data->>'terms') is distinct from 'true' or (p_data->>'privacy') is distinct from 'true'
    then raise exception 'required consent missing' using errcode='22023'; end if;
  v_name := btrim(coalesce(p_data->>'nickname',''));
  v_boat := btrim(coalesce(p_data->>'boatName','나의 첫 돛단배'));
  v_design := coalesce(p_data->>'design','ocean');
  begin
    v_interests := coalesce(array(select jsonb_array_elements_text(p_data->'interests')),'{}');
    v_regions := coalesce(array(select jsonb_array_elements_text(p_data->'regions')),'{}');
  exception when others then raise exception 'invalid preferences' using errcode='22023';
  end;
  if length(v_name) not between 2 and 20 or length(v_boat) not between 1 and 40 or v_design not in ('ocean','white')
    or not (v_interests <@ array['date','solo','friends','fandom','dog','family']::text[]) or not public.daylog_member_valid_regions(v_regions)
    then raise exception 'invalid onboarding' using errcode='22023'; end if;
  perform public.daylog_ensure_boat();
  insert into public.explorer_profiles(user_id) values(uid) on conflict do nothing;
  if exists(select 1 from public.explorer_profiles where user_id=uid and onboarded_at is not null) then
    return public.daylog_member_state();  -- A retried submission changes nothing.
  end if;
  perform public.daylog_nickname_guard(v_name);
  update public.explorer_profiles set nickname=v_name,interests=v_interests,preferred_regions=v_regions,
    marketing_opt_in=coalesce((p_data->>'marketing')::boolean,false),marketing_updated_at=now(),
    terms_agreed_at=coalesce(terms_agreed_at,now()),onboarded_at=now() where user_id=uid;
  update public.user_boats set name=v_boat,design=v_design,
    equipment=jsonb_build_object('preset',case when v_design='white' then 'cloud' else 'ocean' end) where user_id=uid;
  return public.daylog_member_state();
end;
$$;

create function public.daylog_member_preferences(p_interests text[],p_regions text[],p_marketing boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_community_rate('member',20);
  if p_interests is null or not (p_interests <@ array['date','solo','friends','fandom','dog','family']::text[])
    or not public.daylog_member_valid_regions(p_regions) or p_marketing is null then raise exception 'invalid preferences' using errcode='22023'; end if;
  insert into public.explorer_profiles(user_id) values(auth.uid()) on conflict do nothing;
  update public.explorer_profiles set interests=p_interests,preferred_regions=p_regions,
    marketing_updated_at=case when marketing_opt_in is distinct from p_marketing then now() else marketing_updated_at end,
    marketing_opt_in=p_marketing where user_id=auth.uid();
  return public.daylog_member_state();
end;
$$;

create function public.daylog_profile_boat(p_show boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform public.daylog_community_rate('profile',15);
  if p_show is null then raise exception 'invalid' using errcode='22023'; end if;
  insert into public.explorer_profiles(user_id) values(auth.uid()) on conflict do nothing;
  update public.explorer_profiles set show_boat=p_show where user_id=auth.uid();
  return public.daylog_member_state();
end;
$$;

-- Removes the profile photo reference and returns the file to delete from Storage.
create function public.daylog_avatar_clear() returns uuid
language plpgsql security definer set search_path='' as $$
declare old_file uuid;
begin
  perform public.daylog_community_rate('avatar',8);
  select avatar into old_file from public.explorer_profiles where user_id=auth.uid() for update;
  update public.explorer_profiles set avatar=null where user_id=auth.uid();
  return old_file;
end;
$$;

revoke all on function public.daylog_nickname_taken(text,uuid),public.daylog_nickname_guard(text),public.daylog_nickname_available(text),
  public.daylog_member_state(),public.daylog_member_valid_regions(text[]),public.daylog_member_onboard(jsonb),
  public.daylog_member_preferences(text[],text[],boolean),public.daylog_profile_boat(boolean),public.daylog_avatar_clear()
  from public,anon,authenticated;
grant execute on function public.daylog_nickname_available(text) to anon,authenticated;
grant execute on function public.daylog_member_state(),public.daylog_member_onboard(jsonb),public.daylog_member_preferences(text[],text[],boolean),
  public.daylog_profile_boat(boolean),public.daylog_avatar_clear() to authenticated;
commit;
