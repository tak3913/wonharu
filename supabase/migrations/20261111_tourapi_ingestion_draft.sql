-- REVIEW ONLY. Apply after 20261111_event_admin_audit_draft.sql and explicit approval.
-- 1) 'unclassified'(미분류) 카테고리: TourAPI 등 분류가 불확실한 수집 행사를 초안으로 받기 위한 값. 게시 불가.
-- 2) ingest_tourapi_event: service_role 전용 TourAPI 초안 저장 함수. 기존 행사는 덮어쓰지 않고 변경 검토로만 표시.
-- 기존 행·KOPIS 함수·RLS 정책은 변경하지 않는다.
begin;

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'ingest_tourapi_event') then
    raise exception 'TourAPI ingestion function already exists; stop and review';
  end if;
  if to_regclass('public.venue_sources') is null or to_regclass('public.ingestion_run_items') is null
    or to_regclass('public.event_admin_actions') is null then
    raise exception 'Apply metropolitan and admin audit migrations first';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.events'::regclass
      and conname = 'events_category_check'
      and pg_get_constraintdef(oid) like '%performance%' and pg_get_constraintdef(oid) not like '%unclassified%') then
    raise exception 'Unexpected events_category_check; stop and review';
  end if;
  if exists (select 1 from public.event_sources where provider = 'tourapi') then
    raise exception 'TourAPI rows already exist; stop and review';
  end if;
end $$;

alter table public.events drop constraint events_category_check;
alter table public.events add constraint events_category_check
  check (category in ('festival','flea_market','street_performance','indoor_performance','performance','unclassified'));
alter table public.events add constraint events_unclassified_not_published_check
  check (category <> 'unclassified' or publication_status <> 'published');

create function public.ingest_tourapi_event(
  p_run_id uuid, p_event jsonb, p_venue jsonb, p_event_source jsonb, p_source_snapshot jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_event_id uuid;
  v_venue_id uuid;
  v_source public.event_sources%rowtype;
begin
  if current_user <> 'service_role' then raise exception 'Service role required'; end if;
  if not exists (select 1 from public.ingestion_runs where id = p_run_id and provider = 'tourapi' and status = 'running') then
    raise exception 'TourAPI run is not active';
  end if;
  if jsonb_typeof(p_event) is distinct from 'object' or jsonb_typeof(p_venue) is distinct from 'object'
    or jsonb_typeof(p_event_source) is distinct from 'object' or jsonb_typeof(p_event->'details') is distinct from 'object'
    or p_source_snapshot is distinct from jsonb_build_object('event',p_event,'venue',p_venue)
    or p_event - array['title','category','description','operation_status','poster_url','start_date','end_date','details'] <> '{}'::jsonb
    or (p_event->'details') - array['genre','performance_form','runtime','age','price','schedule_text','official_url',
      'source_name','image_copyright','organizer','contact','suggested_category'] <> '{}'::jsonb
    or p_venue - array['name','address','district','latitude','longitude','sido_code','sido_name','sigungu_code','sigungu_name',
      'city_code','city_name','district_code','district_name','address_source','region_status'] <> '{}'::jsonb
    or p_event_source - array['provider','external_id','last_collected_at'] <> '{}'::jsonb
    or coalesce(p_event_source->>'provider','') <> 'tourapi'
    or coalesce(p_event_source->>'external_id','') !~ '^[0-9]{1,20}$'
    or coalesce(p_event->>'category','') not in ('festival','flea_market','street_performance','indoor_performance','performance','unclassified')
    or coalesce(p_event->'details'->>'performance_form','') not in ('indoor','outdoor','street','unknown')
    or coalesce(p_event->>'operation_status','') not in ('unknown','scheduled','changed','cancelled','completed')
    or coalesce(p_venue->>'region_status','') not in ('verified','unverified')
    or nullif(btrim(coalesce(p_event->>'title','')), '') is null
    or coalesce(p_event->>'start_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or coalesce(p_event->>'end_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or nullif(btrim(coalesce(p_venue->>'name','')), '') is null
    or nullif(btrim(coalesce(p_venue->>'address','')), '') is null
    or nullif(p_venue->>'address_source','') is null then
    raise exception 'Invalid TourAPI event payload';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tourapi:event:' || (p_event_source->>'external_id'), 0));

  select * into v_source from public.event_sources
    where provider = 'tourapi' and external_id = p_event_source->>'external_id' for update;
  if found then
    if v_source.source_snapshot is not distinct from p_source_snapshot then
      update public.event_sources set last_collected_at = (p_event_source->>'last_collected_at')::timestamptz where id = v_source.id;
      return 'unchanged';
    end if;
    -- 관리자가 고쳤을 수 있으므로 기존 행사는 덮어쓰지 않고 원본 변경 검토만 요청한다.
    update public.event_sources set source_snapshot = p_source_snapshot, needs_review = true,
      last_collected_at = (p_event_source->>'last_collected_at')::timestamptz where id = v_source.id;
    return 'review_pending';
  end if;

  -- TourAPI에는 장소 ID가 없어 행사별 장소를 미검증 상태로 만든다. 위치 검증은 관리자가 한다.
  insert into public.venues (name,address,district,latitude,longitude,location_status,sido_code,sido_name,
    sigungu_code,sigungu_name,city_code,city_name,district_code,district_name,address_source,region_status)
  values (p_venue->>'name',p_venue->>'address',p_venue->>'district',(p_venue->>'latitude')::numeric,(p_venue->>'longitude')::numeric,
    'unverified',p_venue->>'sido_code',p_venue->>'sido_name',p_venue->>'sigungu_code',p_venue->>'sigungu_name',
    p_venue->>'city_code',p_venue->>'city_name',p_venue->>'district_code',p_venue->>'district_name',
    p_venue->>'address_source',p_venue->>'region_status')
  returning id into v_venue_id;
  insert into public.venue_sources(venue_id,provider,external_id,source_url,last_collected_at)
    values (v_venue_id,'tourapi',p_event_source->>'external_id',null,(p_event_source->>'last_collected_at')::timestamptz);
  insert into public.events(title,category,description,publication_status,operation_status,poster_url,venue_id,start_date,end_date,details)
  values (p_event->>'title',p_event->>'category',p_event->>'description','draft',p_event->>'operation_status',
    p_event->>'poster_url',v_venue_id,(p_event->>'start_date')::date,(p_event->>'end_date')::date,p_event->'details')
  returning id into v_event_id;
  insert into public.event_sources(event_id,provider,external_id,source_url,last_collected_at,last_verified_at,
    source_snapshot,last_applied_snapshot,needs_review)
  values (v_event_id,'tourapi',p_event_source->>'external_id',null,(p_event_source->>'last_collected_at')::timestamptz,
    (p_event_source->>'last_collected_at')::timestamptz,p_source_snapshot,p_source_snapshot,false);
  return 'created';
end;
$$;

revoke all on function public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb) to service_role;
commit;
