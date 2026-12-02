begin;

-- Keep the existing authorization, media checks and publication transaction.
alter function public.daylog_save_course(uuid,integer,jsonb,boolean) rename to daylog_save_course_base;
revoke all on function public.daylog_save_course_base(uuid,integer,jsonb,boolean) from public,anon,authenticated;
alter function public.daylog_course_content(uuid,boolean) rename to daylog_course_content_base;

create function public.daylog_course_content(p_id uuid,p_public boolean default false) returns jsonb
language sql stable security definer set search_path='' as $$
  select case when version.snapshot ? 'story' then
    content || jsonb_strip_nulls(jsonb_build_object(
      'estimatedMinutes',version.snapshot->'story'->'estimatedMinutes',
      'difficulty',version.snapshot->'story'->'difficulty'
    )) || jsonb_build_object('stops',coalesce((
      select jsonb_agg(item || coalesce((version.snapshot->'story'->'stops')->(ordinality::integer-1),'{}'::jsonb) order by ordinality)
      from jsonb_array_elements(content->'stops') with ordinality as stops(item,ordinality)
    ),'[]'::jsonb))
  else content end
  from public.courses c
  cross join lateral (select public.daylog_course_content_base(c.id,p_public) as content) original
  left join public.course_versions version on version.course_id=c.id and version.revision=c.live_revision
  where c.id=p_id;
$$;
revoke all on function public.daylog_course_content(uuid,boolean) from public,anon,authenticated;

create function public.daylog_save_course(p_id uuid,p_revision integer,p_data jsonb,p_publish boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  details jsonb;
begin
  if (p_data->'estimatedMinutes' is not null and p_data->'estimatedMinutes' <> 'null' and
      (jsonb_typeof(p_data->'estimatedMinutes') <> 'number' or coalesce(p_data->>'estimatedMinutes','') !~ '^[1-9][0-9]{0,3}$'
       or (p_data->>'estimatedMinutes')::numeric not between 1 and 1440))
    or (p_data->>'difficulty' is not null and (jsonb_typeof(p_data->'difficulty') <> 'string'
      or p_data->>'difficulty' not in ('','easy','moderate','challenging')))
    then raise exception 'invalid story summary' using errcode='22023'; end if;

  result := public.daylog_save_course_base(p_id,p_revision,p_data,p_publish);
  if exists (
    select 1 from jsonb_array_elements(p_data->'stops') as stops(stop)
    cross join lateral jsonb_each(stop) as fields(key,value)
    where key in ('menu','tips','travelMode') and (
      jsonb_typeof(value)<>'string'
      or (key='menu' and length(value#>>'{}')>240)
      or (key='tips' and length(value#>>'{}')>500)
      or (key='travelMode' and value#>>'{}' not in ('','walk','car','transit'))
    )
  ) then raise exception 'invalid story stop' using errcode='22023'; end if;

  if p_publish then
    select jsonb_strip_nulls(jsonb_build_object('estimatedMinutes',p_data->'estimatedMinutes',
      'difficulty',nullif(p_data->>'difficulty',''),
      'stops',coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'menu',nullif(btrim(stop->>'menu'),''),
        'tips',nullif(btrim(stop->>'tips'),''),
        'travelMode',nullif(stop->>'travelMode','')
      )) order by ordinality),'[]'::jsonb)
    )) into details
    from jsonb_array_elements(p_data->'stops') with ordinality as stops(stop,ordinality);
    update public.course_versions set snapshot=snapshot||jsonb_build_object('story',details)
      where course_id=p_id and revision=(result->>'liveRevision')::integer;
  end if;
  return result;
end;
$$;
revoke all on function public.daylog_save_course(uuid,integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.daylog_save_course(uuid,integer,jsonb,boolean) to authenticated;

-- Public journals can show their course plan when their source remains public.
-- Coordinates come from the immutable planned stop snapshot, without device coordinates.
alter function public.daylog_public_journal(uuid) rename to daylog_public_journal_base;
revoke all on function public.daylog_public_journal_base(uuid) from public,anon,authenticated;
create function public.daylog_public_journal(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select journal || case when journal->>'courseSlug' is not null and v.course_revision is not null then
    jsonb_build_object('plan',(
      select jsonb_agg(jsonb_build_object('position',s.position,'coords',jsonb_build_array(s.place->'longitude',s.place->'latitude')) order by s.position)
      from public.voyage_stops s where s.voyage_id=p_id
        and jsonb_typeof(s.place->'longitude')='number' and jsonb_typeof(s.place->'latitude')='number'
    ))
  else '{}'::jsonb end
  from public.voyages v
  cross join lateral (select public.daylog_public_journal_base(v.id) as journal) original
  where v.id=p_id and journal is not null;
$$;
revoke all on function public.daylog_public_journal(uuid) from public,anon,authenticated;
grant execute on function public.daylog_public_journal(uuid) to anon,authenticated;

create table if not exists public.daylog_course_ratings (
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  score smallint not null check (score between 1 and 5),
  primary key (course_id,user_id)
);
alter table public.daylog_course_ratings enable row level security;
revoke all on public.daylog_course_ratings from public,anon,authenticated;

create function public.daylog_course_story_journals(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'author',public.daylog_public_person(c.author_id,auth.uid()),
    'ratings',(select jsonb_build_object('count',count(*),'average',round(avg(r.score),1))
      from public.daylog_course_ratings r where r.course_id=c.id and public.daylog_listed_author(r.user_id)
      and not public.daylog_blocked(r.user_id,auth.uid())),
    'canRate',exists(select 1 from public.voyages v where v.course_id=c.id and v.user_id=auth.uid() and v.outcome='full'),
    'ownScore',(select score from public.daylog_course_ratings where course_id=c.id and user_id=auth.uid()),
    'journals',coalesce((select jsonb_agg(review order by published_at desc nulls last,id) from (
      select j.published_at,v.id,jsonb_build_object('id',v.id,'title',j.title,'cover',j.cover_id,'introduction',left(j.introduction,300),
        'date',(v.started_at at time zone 'Asia/Seoul')::date,
        'author',public.daylog_public_person(v.user_id,auth.uid())) as review
      from public.voyages v join public.voyage_journals j on v.id=j.voyage_id
      where v.course_id=c.id and j.published and v.status='completed' and public.daylog_listed_author(v.user_id)
        and not public.daylog_blocked(v.user_id,auth.uid())
      order by j.published_at desc nulls last,v.id limit 6
    ) entries),'[]'::jsonb),
    'related',coalesce((select jsonb_agg(entry order by published_at desc,id) from (
      select other.published_at,other.id,jsonb_build_object('slug',other.slug,'title',other.title) as entry
      from public.courses other where other.author_id=c.author_id and other.id<>c.id and other.status='published' and other.published_at<=now()
      and public.daylog_listed_author(other.author_id)
      order by other.published_at desc,other.id limit 3
    ) entries),'[]'::jsonb)
  )
  from public.courses c
  where c.slug=p_slug and c.status='published' and c.published_at<=now()
    and not public.daylog_blocked(c.author_id,auth.uid());
$$;

create function public.daylog_course_story_rate(p_slug text,p_score integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  member uuid := auth.uid();
  target uuid;
begin
  if member is null or (p_score is not null and p_score not between 1 and 5)
    then raise exception 'invalid rating' using errcode='22023'; end if;
  perform public.daylog_assert_active(member);
  select id into target from public.courses where slug=p_slug and status='published' and published_at<=now()
    and not public.daylog_blocked(author_id,member) for share;
  if not found then raise exception 'course not found' using errcode='P0002'; end if;
  if p_score is null then
    delete from public.daylog_course_ratings where course_id=target and user_id=member;
  else
    if not exists (select 1 from public.voyages where course_id=target and user_id=member and outcome='full')
      then raise exception 'completed voyage required' using errcode='PT403'; end if;
    insert into public.daylog_course_ratings(course_id,user_id,score) values (target,member,p_score)
      on conflict (course_id,user_id) do update set score=excluded.score;
  end if;
  return public.daylog_course_story_journals(p_slug);
end;
$$;

revoke all on function public.daylog_course_story_journals(text),public.daylog_course_story_rate(text,integer)
  from public,anon,authenticated;
grant execute on function public.daylog_course_story_journals(text) to anon,authenticated;
grant execute on function public.daylog_course_story_rate(text,integer) to authenticated;

commit;
