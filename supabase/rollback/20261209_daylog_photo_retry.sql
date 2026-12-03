begin;
drop function if exists public.daylog_voyage_photo_reserve_deduplicated(uuid,uuid,smallint,uuid,integer,text);
notify pgrst, 'reload schema';
commit;
