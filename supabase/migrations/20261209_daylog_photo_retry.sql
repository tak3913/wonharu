begin;

-- Keep the original RPC contract for already deployed clients. The new
-- endpoint can finalize the ID returned in a reused Storage path.
create or replace function public.daylog_voyage_photo_reserve_deduplicated(
  p_user uuid, p_id uuid, p_position smallint, p_photo uuid, p_size integer, p_digest text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  existing uuid;
begin
  -- Match the underlying reservation's lock order.
  perform 1 from public.user_boats where user_id=p_user for update;
  perform 1 from public.voyages
    where id=p_id and user_id=p_user
      and (status in ('in_progress','paused') or (visit_policy='photo' and status='completed'))
    for update;

  if found and not exists (select 1 from public.voyage_photos where id=p_photo) then
    select id into existing from public.voyage_photos
      where user_id=p_user and voyage_id=p_id and stop_position=p_position
        and digest=p_digest and file_bytes=p_size and status<>'deleting'
      order by (status='ready') desc, position, id limit 1;
    if found then
      if p_photo is null then raise exception 'invalid photo' using errcode='22023'; end if;
      return public.daylog_voyage_photo_path(p_user,p_id,existing);
    end if;
  end if;

  return public.daylog_voyage_photo_reserve(p_user,p_id,p_position,p_photo,p_size,p_digest);
end;
$$;
revoke all on function public.daylog_voyage_photo_reserve_deduplicated(uuid,uuid,smallint,uuid,integer,text)
  from public,anon,authenticated;
grant execute on function public.daylog_voyage_photo_reserve_deduplicated(uuid,uuid,smallint,uuid,integer,text)
  to service_role;

notify pgrst, 'reload schema';
commit;
