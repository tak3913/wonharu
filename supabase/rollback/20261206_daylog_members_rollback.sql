-- Rollback for 20261206_daylog_members.sql (Phase 6). Run only with approval, in one transaction.
-- Restores the Phase 4 profile functions and removes the member columns. Profiles created by the backfill stay
-- (they hold defaults only and the Phase 4 code creates them on demand anyway).
begin;
drop function if exists public.daylog_avatar_clear(), public.daylog_profile_boat(boolean),
  public.daylog_member_preferences(text[],text[],boolean), public.daylog_member_onboard(jsonb),
  public.daylog_member_valid_regions(text[]), public.daylog_member_state(),
  public.daylog_nickname_available(text), public.daylog_nickname_guard(text), public.daylog_nickname_taken(text,uuid);
create or replace function public.daylog_profile_save(p_name text,p_intro text,p_visible boolean,p_stamps boolean) returns jsonb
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

create or replace function public.daylog_profile(p_id uuid) returns jsonb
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
drop index if exists public.daylog_profiles_nickname;
alter table public.explorer_profiles
  drop constraint if exists explorer_profiles_interests,
  drop constraint if exists explorer_profiles_regions,
  drop column if exists show_boat, drop column if exists interests, drop column if exists preferred_regions,
  drop column if exists marketing_opt_in, drop column if exists marketing_updated_at,
  drop column if exists terms_agreed_at, drop column if exists onboarded_at;
commit;
