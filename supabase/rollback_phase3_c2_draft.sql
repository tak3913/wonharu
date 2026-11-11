-- REVIEW ONLY. Never run automatically. Stop ingestion and verify dependencies first.
-- This rollback refuses to discard a category used by any stored event.
begin;

do $$
begin
  if exists (select 1 from public.events where category = 'performance') then
    raise exception 'Cannot restore old category check while performance events exist';
  end if;
end $$;

drop function public.ingest_kopis_metropolitan_event(uuid,jsonb,jsonb,jsonb,jsonb,jsonb);
alter table public.events drop constraint events_performance_form_check;
alter table public.events drop constraint events_category_check;
alter table public.events add constraint events_category_check
  check (category in ('festival','flea_market','street_performance','indoor_performance'));

commit;
