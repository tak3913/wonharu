begin;
drop policy if exists sailro_events_insert_only on public.sailro_events;
revoke insert on public.sailro_events from anon, authenticated;
commit;
