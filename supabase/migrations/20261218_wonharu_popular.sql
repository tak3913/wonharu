begin;

create index if not exists wonharu_reactions_by_day_idx
  on public.wonharu_reactions (day_key, owner);

create or replace function public.wonharu_popular_days()
returns table(day jsonb, interest_count integer)
language sql stable set search_path = '' as $$
  select to_jsonb(d), ranked.interest_count
  from (
    select active.id, count(distinct r.owner)::integer as interest_count
    from public.wonharu_days active
    join public.wonharu_reactions r on r.day_key = active.id::text and r.owner <> active.owner
    where active.visibility = 'public'
    group by active.id, active.created_at
    order by interest_count desc, active.created_at desc, active.id
    limit 6
  ) ranked
  join public.wonharu_days d on d.id = ranked.id
  order by ranked.interest_count desc, d.created_at desc, d.id;
$$;

revoke all on function public.wonharu_popular_days() from public, anon, authenticated;
grant execute on function public.wonharu_popular_days() to service_role;

commit;
