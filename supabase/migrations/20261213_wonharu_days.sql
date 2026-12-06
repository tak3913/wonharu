begin;

-- Timed records are independent from untimed course and voyage snapshots.
create table public.wonharu_days (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 72),
  location text not null default '' check (char_length(location) <= 80),
  category text not null check (category in ('date', 'solo', 'everyday')),
  visibility text not null check (visibility in ('private', 'public')),
  stops jsonb not null check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) between 1 and 12),
  created_at timestamptz not null default now()
);
create index wonharu_public_feed on public.wonharu_days (created_at desc, id) where visibility = 'public';
create index wonharu_owner_days on public.wonharu_days (owner, created_at desc, id);

create table public.wonharu_reactions (
  owner uuid not null references auth.users(id) on delete cascade,
  day_key text not null,
  kind text not null check (kind in ('like', 'bookmark')),
  created_at timestamptz not null default now(),
  primary key (owner, day_key, kind)
);
create index wonharu_saved_days on public.wonharu_reactions (owner, created_at desc) where kind = 'bookmark';

alter table public.wonharu_days enable row level security;
alter table public.wonharu_reactions enable row level security;
revoke all on public.wonharu_days, public.wonharu_reactions from public, anon, authenticated;
grant select, insert, update, delete on public.wonharu_days, public.wonharu_reactions to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wonharu-media', 'wonharu-media', false, 3145728, array['image/webp', 'video/mp4', 'video/webm']);

create policy wonharu_media_server_only on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'wonharu-media') with check (bucket_id <> 'wonharu-media');

create function public.wonharu_write_budget(p_owner uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  window_minute bigint := floor(extract(epoch from clock_timestamp()) / 60);
  hits integer;
  max_hits integer;
begin
  perform public.daylog_assert_active(p_owner);
  max_hits := case p_action when 'upload' then 24 when 'save' then 12 when 'reaction' then 40 end;
  if max_hits is null or p_owner is null then raise exception 'invalid write' using errcode = '22023'; end if;
  insert into public.community_rate_limits as rate (user_id, kind, minute, count)
  values (p_owner, 'wonharu-' || p_action, window_minute, 1)
  on conflict (user_id, kind) do update
  set minute = excluded.minute, count = case when rate.minute = excluded.minute then rate.count + 1 else 1 end
  returning count into hits;
  if hits > max_hits then raise exception 'too many requests' using errcode = 'PT429'; end if;
end;
$$;
revoke all on function public.wonharu_write_budget(uuid, text) from public, anon, authenticated;
grant execute on function public.wonharu_write_budget(uuid, text) to service_role;

commit;
