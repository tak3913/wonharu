-- PHASE 3-C1 REVIEW ONLY. Do not apply before separate approval.
-- Requires 20261110_performance_category_draft.sql when using category=performance.
-- Adds one service-role-only transactional ingest function; no table alterations.
begin;

do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event'
  ) then
    raise exception 'KOPIS ingestion function name already exists; stop and review';
  end if;
  if to_regclass('public.events') is null or to_regclass('public.venue_sources') is null
    or to_regclass('public.ingestion_runs') is null then
    raise exception 'Metropolitan event schema is missing; stop and review';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.events'::regclass)
    or not (select relrowsecurity from pg_class where oid = 'public.venue_sources'::regclass)
    or not (select relrowsecurity from pg_class where oid = 'public.ingestion_runs'::regclass) then
    raise exception 'Expected ingestion table RLS is disabled; stop and review';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass and conname = 'events_performance_form_check'
  ) then
    raise exception 'Apply the approved performance category migration first';
  end if;
end $$;

create function public.ingest_kopis_metropolitan_event(
  p_run_id uuid, p_event jsonb, p_venue jsonb,
  p_event_source jsonb, p_venue_source jsonb, p_source_snapshot jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_event_id uuid;
  v_venue_id uuid;
  v_source public.event_sources%rowtype;
  v_event public.events%rowtype;
  v_old jsonb;
  v_changed boolean;
begin
  -- SECURITY INVOKER means current_user is the effective database role.
  -- Do not trust a separately supplied JWT role claim for this gate.
  if current_user <> 'service_role' then
    raise exception 'Service role required';
  end if;
  if not exists (select 1 from public.ingestion_runs where id = p_run_id
      and provider = 'kopis' and status = 'running') then
    raise exception 'KOPIS run is not active';
  end if;
  if jsonb_typeof(p_event) is distinct from 'object'
    or jsonb_typeof(p_venue) is distinct from 'object'
    or jsonb_typeof(p_event_source) is distinct from 'object'
    or jsonb_typeof(p_venue_source) is distinct from 'object'
    or jsonb_typeof(p_source_snapshot) is distinct from 'object'
    or jsonb_typeof(p_event->'details') is distinct from 'object'
    or p_source_snapshot is distinct from jsonb_build_object('event',p_event,'venue',p_venue)
    or p_event - array['title','category','description','operation_status','poster_url','start_date','end_date','details'] <> '{}'::jsonb
    or (p_event->'details') - array['genre','performance_form','cast','runtime','age','price','schedule_text'] <> '{}'::jsonb
    or p_venue - array['name','address','district','latitude','longitude','location_status','sido_code','sido_name','sigungu_code','sigungu_name','city_code','city_name','district_code','district_name','address_source','region_status'] <> '{}'::jsonb
    or p_event_source - array['provider','external_id','source_url','last_collected_at','last_verified_at'] <> '{}'::jsonb
    or p_venue_source - array['provider','external_id','source_url','last_collected_at'] <> '{}'::jsonb
    or coalesce(p_event_source->>'provider','') <> 'kopis'
    or coalesce(p_venue_source->>'provider','') <> 'kopis'
    or coalesce(p_event_source->>'external_id','') !~ '^PF[0-9]+$'
    or coalesce(p_venue_source->>'external_id','') !~ '^FC[0-9]+$'
    or (p_event_source->>'source_url') is distinct from
      ('https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=' || coalesce(p_event_source->>'external_id',''))
    or (p_venue_source->>'source_url') is distinct from
      ('https://www.kopis.or.kr/por/db/prfplc/prfplcView.do?mt10Id=' || coalesce(p_venue_source->>'external_id',''))
    or coalesce(p_event->>'category','') not in ('performance','indoor_performance','street_performance')
    or coalesce(p_venue->>'region_status','') <> 'verified'
    or coalesce(p_venue->>'sido_code','') not in ('1100000000','4100000000','2800000000')
    or coalesce(p_venue->>'location_status','') <> 'unverified'
    or nullif(btrim(coalesce(p_event->>'title','')), '') is null
    or coalesce(p_event->>'start_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or coalesce(p_event->>'end_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or nullif(btrim(coalesce(p_venue->>'name','')), '') is null
    or nullif(p_venue->>'address_source','') is null then
    raise exception 'Invalid KOPIS event payload';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'kopis:event:' || (p_event_source->>'external_id'), 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'kopis:venue:' || (p_venue_source->>'external_id'), 0));

  select * into v_source from public.event_sources
    where provider = 'kopis' and external_id = p_event_source->>'external_id' for update;
  if found then
    if v_source.source_snapshot is not distinct from p_source_snapshot then
      update public.event_sources set last_collected_at = (p_event_source->>'last_collected_at')::timestamptz,
        last_verified_at = (p_event_source->>'last_verified_at')::timestamptz
        where id = v_source.id;
      return 'unchanged';
    end if;
    select * into v_event from public.events where id = v_source.event_id for update;
    if v_event.publication_status in ('published','archived') then
      update public.event_sources set source_snapshot = p_source_snapshot,
        last_collected_at = (p_event_source->>'last_collected_at')::timestamptz,
        last_verified_at = (p_event_source->>'last_verified_at')::timestamptz,
        needs_review = true where id = v_source.id;
      return 'review_pending';
    end if;
  end if;

  select venue_id into v_venue_id from public.venue_sources
    where provider = 'kopis' and external_id = p_venue_source->>'external_id';
  if v_venue_id is null then
    insert into public.venues (
      name,address,district,latitude,longitude,location_status,
      sido_code,sido_name,sigungu_code,sigungu_name,city_code,city_name,
      district_code,district_name,address_source,region_status
    ) values (
      p_venue->>'name',p_venue->>'address',p_venue->>'district',
      (p_venue->>'latitude')::numeric,(p_venue->>'longitude')::numeric,
      'unverified',p_venue->>'sido_code',p_venue->>'sido_name',
      p_venue->>'sigungu_code',p_venue->>'sigungu_name',
      p_venue->>'city_code',p_venue->>'city_name',
      p_venue->>'district_code',p_venue->>'district_name',
      p_venue->>'address_source','verified'
    ) returning id into v_venue_id;
    insert into public.venue_sources(venue_id,provider,external_id,source_url,last_collected_at)
      values (v_venue_id,'kopis',p_venue_source->>'external_id',
        p_venue_source->>'source_url',(p_venue_source->>'last_collected_at')::timestamptz);
  else
    update public.venue_sources set last_collected_at = (p_venue_source->>'last_collected_at')::timestamptz,
      source_url = p_venue_source->>'source_url'
      where provider = 'kopis' and external_id = p_venue_source->>'external_id';
  end if;

  if v_source.id is null then
    insert into public.events(title,category,description,publication_status,operation_status,
      poster_url,venue_id,start_date,end_date,details)
    values (p_event->>'title',p_event->>'category',p_event->>'description','draft',
      p_event->>'operation_status',p_event->>'poster_url',v_venue_id,
      (p_event->>'start_date')::date,(p_event->>'end_date')::date,p_event->'details')
      returning id into v_event_id;
    insert into public.event_sources(event_id,provider,external_id,source_url,
      last_collected_at,last_verified_at,source_snapshot,last_applied_snapshot,needs_review)
    values (v_event_id,'kopis',p_event_source->>'external_id',
      p_event_source->>'source_url',(p_event_source->>'last_collected_at')::timestamptz,
      (p_event_source->>'last_verified_at')::timestamptz,p_source_snapshot,p_source_snapshot,false);
    return 'created';
  end if;
  v_old := v_source.last_applied_snapshot->'event';
  -- A changed field is updated only if it still equals the last source value.
  update public.events set
    title = case when v_old is not null and title is not distinct from v_old->>'title'
      then p_event->>'title' else title end,
    category = case when v_old is not null and category is not distinct from v_old->>'category'
      then p_event->>'category' else category end,
    description = case when v_old is not null and description is not distinct from v_old->>'description'
      then p_event->>'description' else description end,
    operation_status = case when v_old is not null and operation_status is not distinct from v_old->>'operation_status'
      then p_event->>'operation_status' else operation_status end,
    poster_url = case when v_old is not null and poster_url is not distinct from v_old->>'poster_url'
      then p_event->>'poster_url' else poster_url end,
    start_date = case when v_old is not null and start_date is not distinct from (v_old->>'start_date')::date
      then (p_event->>'start_date')::date else start_date end,
    end_date = case when v_old is not null and end_date is not distinct from (v_old->>'end_date')::date
      then (p_event->>'end_date')::date else end_date end,
    details = case when v_old is not null and details is not distinct from v_old->'details'
      then p_event->'details' else details end
  where id = v_event.id;

  -- The last applied snapshot tracks each field that the importer was allowed to change.
  select jsonb_build_object('event',jsonb_build_object(
    'title',case when v_event.title is not distinct from v_old->>'title' then p_event->'title' else v_old->'title' end,
    'category',case when v_event.category is not distinct from v_old->>'category' then p_event->'category' else v_old->'category' end,
    'description',case when v_event.description is not distinct from v_old->>'description' then p_event->'description' else v_old->'description' end,
    'operation_status',case when v_event.operation_status is not distinct from v_old->>'operation_status' then p_event->'operation_status' else v_old->'operation_status' end,
    'poster_url',case when v_event.poster_url is not distinct from v_old->>'poster_url' then p_event->'poster_url' else v_old->'poster_url' end,
    'start_date',case when v_event.start_date is not distinct from (v_old->>'start_date')::date then p_event->'start_date' else v_old->'start_date' end,
    'end_date',case when v_event.end_date is not distinct from (v_old->>'end_date')::date then p_event->'end_date' else v_old->'end_date' end,
    'details',case when v_event.details is not distinct from v_old->'details' then p_event->'details' else v_old->'details' end
  ),'venue',v_source.last_applied_snapshot->'venue') into v_old;
  v_changed := (v_old is distinct from p_source_snapshot)
    or (v_event.venue_id is distinct from v_venue_id);
  update public.event_sources set source_snapshot = p_source_snapshot,
    last_applied_snapshot = v_old,
    needs_review = v_changed,
    last_collected_at = (p_event_source->>'last_collected_at')::timestamptz,
    last_verified_at = (p_event_source->>'last_verified_at')::timestamptz
    where id = v_source.id;
  return case when v_changed then 'review_pending' else 'updated' end;
end;
$$;

revoke all on function public.ingest_kopis_metropolitan_event(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ingest_kopis_metropolitan_event(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
commit;
