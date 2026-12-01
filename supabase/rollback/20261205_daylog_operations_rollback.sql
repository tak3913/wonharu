-- Rollback for 20261205_daylog_operations.sql. Restores the Phase 4 state.
-- Data in the Phase 5 tables (spots, notices, account flags, admin audit) is removed. Export it first if needed.
begin;
drop trigger if exists daylog_courses_restricted on public.courses;
drop trigger if exists daylog_course_likes_restricted on public.course_likes;
drop trigger if exists daylog_course_bookmarks_restricted on public.course_bookmarks;
drop trigger if exists daylog_journals_restricted on public.voyage_journals;
create or replace function public.daylog_community_rate(p_kind text,p_limit integer) returns void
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
create or replace function public.daylog_community_feed(p_mode text default 'recommended',p_region text default null,p_theme text default null,p_offset integer default 0)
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
create or replace function public.daylog_admin_report_status(p_id uuid,p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.is_seoul_event_admin(),false) then raise exception 'admin only' using errcode='42501'; end if;
 if p_status is null or p_status not in ('open','reviewed','dismissed') then raise exception 'invalid status' using errcode='22023'; end if;
 update public.content_reports set status=p_status where id=p_id;
 return found;
end;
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
grant execute on function public.daylog_community_feed(text,text,text,integer),public.daylog_public_courses(text) to anon,authenticated;
grant execute on function public.daylog_admin_report_status(uuid,text) to authenticated;
drop function if exists public.daylog_listed_author(uuid);
drop function if exists public.daylog_assert_active(uuid);
drop function if exists public.daylog_admin_guard();
drop function if exists public.daylog_admin_log(text,text,text,jsonb);
drop function if exists public.daylog_mask_email(text);
drop function if exists public.daylog_restricted_write();
drop function if exists public.daylog_spots_public(text,text,integer);
drop function if exists public.daylog_spot_save(uuid,boolean);
drop function if exists public.daylog_spot_saved();
drop function if exists public.daylog_notices_public();
drop function if exists public.daylog_place_search(text);
drop function if exists public.daylog_admin_overview();
drop function if exists public.daylog_admin_users(text,integer);
drop function if exists public.daylog_admin_user_flag(uuid,boolean,timestamptz,text);
drop function if exists public.daylog_admin_courses(text,integer);
drop function if exists public.daylog_admin_course_update(uuid,jsonb);
drop function if exists public.daylog_admin_course_hide(uuid,text);
drop function if exists public.daylog_admin_journals(integer);
drop function if exists public.daylog_admin_journal_hide(uuid,text);
drop function if exists public.daylog_admin_comments(integer);
drop function if exists public.daylog_admin_comment_delete(uuid,text);
drop function if exists public.daylog_admin_spots(text,integer);
drop function if exists public.daylog_admin_spot_save(uuid,jsonb);
drop function if exists public.daylog_admin_notices();
drop function if exists public.daylog_admin_notice_save(uuid,jsonb);
drop function if exists public.daylog_admin_setting_save(text,bigint);
drop function if exists public.daylog_admin_actions_list(integer);
drop function if exists public.daylog_storage_orphans(integer);
drop function if exists public.daylog_stale_photo_reservations();
drop function if exists public.daylog_admin_storage_cleaned(integer,integer);
drop function if exists public.daylog_account_delete_prepare(uuid);
drop table if exists public.daylog_spot_saves, public.daylog_spots, public.daylog_notices, public.daylog_admin_actions, public.daylog_account_flags;
drop index if exists public.daylog_courses_official;
alter table public.courses drop constraint if exists courses_feature_window, drop column if exists official, drop column if exists feature_priority,
  drop column if exists feature_starts, drop column if exists feature_ends, drop column if exists content_checked_on, drop column if exists content_sources;
alter table public.voyage_photos drop column if exists created_at;
commit;
