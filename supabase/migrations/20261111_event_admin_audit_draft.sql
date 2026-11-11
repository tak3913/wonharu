-- Phase 4 draft. Apply to the operating database only after explicit approval.
-- Additive, append-only audit of publication transitions and source review.
begin;

do $$
begin
  if to_regclass('public.events') is null or to_regclass('public.event_sources') is null
    or to_regclass('public.event_admins') is null then
    raise exception 'Phase 3 event tables are required';
  end if;
  if to_regclass('public.event_admin_actions') is not null
    or exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname in ('log_event_publication_action','log_event_source_review')) then
    raise exception 'Phase 4 audit objects already exist; review before applying';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.events'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.event_sources'::regclass) then
    raise exception 'Expected RLS is not enabled';
  end if;
  if exists (select 1 from public.events where publication_status='published'
      and (start_date is null or end_date is null))
    or exists (select 1 from public.venues where location_status='verified'
      and (latitude is null or longitude is null)) then
    raise exception 'Existing published event dates or verified venue coordinates require review';
  end if;
end $$;

alter table public.events add constraint events_published_dates_check
  check (publication_status <> 'published' or (start_date is not null and end_date is not null));
alter table public.venues add constraint venues_verified_coordinates_check
  check (location_status <> 'verified' or (latitude is not null and longitude is not null));

create table public.event_admin_actions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id) on delete set null,
  event_ref uuid not null,
  source_id uuid references public.event_sources(id) on delete set null,
  action text not null check (action in ('publish','unpublish','source_review')),
  old_status text,
  new_status text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text,
  created_at timestamptz not null default now()
);
create index event_admin_actions_event_time_idx on public.event_admin_actions(event_ref, created_at desc);
alter table public.event_admin_actions enable row level security;
revoke all on public.event_admin_actions from anon, authenticated;
grant select on public.event_admin_actions to authenticated;
grant all on public.event_admin_actions to service_role;
create policy event_admin_actions_read on public.event_admin_actions for select to authenticated
  using ((select public.is_seoul_event_admin()));

create function public.log_event_publication_action() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.publication_status <> 'published' then return new; end if;
    insert into public.event_admin_actions(event_id,event_ref,action,old_status,new_status,actor_id,actor_role)
      values (new.id,new.id,'publish',null,new.publication_status,auth.uid(),auth.role());
  elsif old.publication_status is distinct from new.publication_status
    and (old.publication_status = 'published' or new.publication_status = 'published') then
    insert into public.event_admin_actions(event_id,event_ref,action,old_status,new_status,actor_id,actor_role)
      values (new.id,new.id,case when new.publication_status = 'published' then 'publish' else 'unpublish' end,
        old.publication_status,new.publication_status,auth.uid(),auth.role());
  end if;
  return new;
end;
$$;
revoke all on function public.log_event_publication_action() from public, anon, authenticated;
create trigger events_admin_audit after insert or update on public.events
  for each row execute function public.log_event_publication_action();

create function public.log_event_source_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.needs_review and not new.needs_review then
    insert into public.event_admin_actions(event_id,event_ref,source_id,action,actor_id,actor_role)
      values (new.event_id,new.event_id,new.id,'source_review',auth.uid(),auth.role());
  end if;
  return new;
end;
$$;
revoke all on function public.log_event_source_review() from public, anon, authenticated;
create trigger event_sources_admin_audit after update of needs_review on public.event_sources
  for each row execute function public.log_event_source_review();

commit;
