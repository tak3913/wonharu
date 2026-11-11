import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

test('KOPIS RPC는 임시 DB에서 원자성, 중복 방지, 관리자 수정 보호를 지킨다', async () => {
const root = new URL('../supabase/migrations/', import.meta.url);
const db = new PGlite();
const sql = async name => db.exec(await readFile(new URL(name, root), 'utf8'));
await db.exec(`
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema auth to anon, authenticated, service_role;
`);
await sql('20261109_seoul_events.sql');
await sql('20261110_metropolitan_events.sql');
await sql('20261110_performance_category_draft.sql');
await sql('20261110_kopis_ingestion_rpc.sql');
const metadata = await db.query(`select p.prosecdef, p.proconfig,
  (select relrowsecurity from pg_class where oid = 'public.events'::regclass) as events_rls,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'events' and policyname = 'events_read') as read_policies
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event'`);
assert.equal(metadata.rows[0].prosecdef,false);
assert.deepEqual(metadata.rows[0].proconfig,['search_path=""']);
assert.equal(metadata.rows[0].events_rls,true);
assert.equal(metadata.rows[0].read_policies,1);
const run = await db.query("insert into public.ingestion_runs(provider,status,target_start_date,target_end_date) values ('kopis','running','2026-11-10','2026-11-10') returning id");
const runId = run.rows[0].id;
const event = { title:'첫 제목',category:'performance',description:null,operation_status:'scheduled',poster_url:null,start_date:'2026-11-10',end_date:'2026-11-12',details:{performance_form:'unknown',genre:'연극'} };
const venue = { name:'시험 공연장',address:'경기도 수원시 영통구 광교로 1',district:'영통구',latitude:null,longitude:null,location_status:'unverified',sido_code:'4100000000',sido_name:'경기도',sigungu_code:'4111700000',sigungu_name:'수원시 영통구',city_code:'4111000000',city_name:'수원시',district_code:'4111700000',district_name:'영통구',address_source:'KOPIS 공연시설 상세정보',region_status:'verified' };
const eventSource = {provider:'kopis',external_id:'PF123456',source_url:'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=PF123456',last_collected_at:'2026-11-10T00:00:00Z',last_verified_at:'2026-11-10T00:00:00Z'};
const venueSource = {provider:'kopis',external_id:'FC123456',source_url:'https://www.kopis.or.kr/por/db/prfplc/prfplcView.do?mt10Id=FC123456',last_collected_at:'2026-11-10T00:00:00Z'};
const params = (e=event) => [runId,e,venue,eventSource,venueSource,{event:e,venue}].map((value,index) => index ? JSON.stringify(value) : value);
const call = async values => (await db.query('select public.ingest_kopis_metropolitan_event($1::uuid,$2::jsonb,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb) as result',values)).rows[0].result;
const signature = 'public.ingest_kopis_metropolitan_event(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)';
const grants = await db.query(`select
  has_function_privilege('anon',$1,'EXECUTE') as anon,
  has_function_privilege('authenticated',$1,'EXECUTE') as authenticated,
  has_function_privilege('service_role',$1,'EXECUTE') as service_role`,[signature]);
assert.deepEqual(grants.rows[0],{anon:false,authenticated:false,service_role:true});
await db.exec('set role authenticated');
let denied = false;
try { await call(params()); } catch { denied = true; }
assert.equal(denied,true);
await db.exec('reset role');
await db.exec('set role service_role');
await assert.rejects(call([runId,JSON.stringify(event),JSON.stringify(venue),JSON.stringify({...eventSource,external_id:null}),JSON.stringify(venueSource),JSON.stringify({event,venue})]));
await assert.rejects(call([runId,JSON.stringify(event),JSON.stringify(venue),JSON.stringify({...eventSource,source_url:'https://www.kopis.or.kr/?service=forbidden'}),JSON.stringify(venueSource),JSON.stringify({event,venue})]));
await assert.rejects(call([runId,JSON.stringify(event),JSON.stringify(venue),JSON.stringify(eventSource),JSON.stringify(venueSource),JSON.stringify({event:{...event,title:'위조'},venue})]));
await assert.rejects(call([runId,JSON.stringify({...event,details:{...event.details,api_key:'forbidden'}}),JSON.stringify(venue),JSON.stringify(eventSource),JSON.stringify(venueSource),JSON.stringify({event:{...event,details:{...event.details,api_key:'forbidden'}},venue})]));
assert.equal(await call(params()),'created');
assert.equal(await call(params()),'unchanged');
let count = await db.query('select (select count(*) from public.events) as events,(select count(*) from public.venues) as venues,(select count(*) from public.event_occurrences) as occurrences');
assert.deepEqual(count.rows[0],{events:1,venues:1,occurrences:0});
const secondEventSource = {...eventSource,external_id:'PF654321',source_url:'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=PF654321'};
const secondValues = [runId,JSON.stringify({...event,title:'두 번째 공연'}),JSON.stringify(venue),JSON.stringify(secondEventSource),JSON.stringify(venueSource),JSON.stringify({event:{...event,title:'두 번째 공연'},venue})];
assert.equal(await call(secondValues),'created');
count = await db.query('select (select count(*) from public.events) as events,(select count(*) from public.venues) as venues,(select count(*) from public.event_occurrences) as occurrences');
assert.deepEqual(count.rows[0],{events:2,venues:1,occurrences:0});
const badVenueSource = {...venueSource,external_id:'FC999999',source_url:'https://www.kopis.or.kr/por/db/prfplc/prfplcView.do?mt10Id=FC999999'};
const badEventSource = {...eventSource,external_id:'PF999999',source_url:'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?mt20Id=PF999999'};
const badEvent = {...event,start_date:'bad-date'};
let rolledBack = false;
try { await call([runId,JSON.stringify(badEvent),JSON.stringify(venue),JSON.stringify(badEventSource),JSON.stringify(badVenueSource),JSON.stringify({event:badEvent,venue})]); }
catch { rolledBack = true; }
assert.equal(rolledBack,true);
const orphan = await db.query("select count(*) as count from public.venue_sources where external_id='FC999999'");
assert.equal(orphan.rows[0].count,0);
let changed = {...event,title:'바뀐 제목'};
assert.equal(await call(params(changed)),'updated');
let title = await db.query("select title from public.events e join public.event_sources s on s.event_id=e.id where s.external_id='PF123456'");
assert.equal(title.rows[0].title,'바뀐 제목');
await db.exec("update public.events set title='관리자 제목'");
changed = {...event,title:'또 바뀐 제목'};
assert.equal(await call(params(changed)),'review_pending');
title = await db.query("select title from public.events e join public.event_sources s on s.event_id=e.id where s.external_id='PF123456'");
assert.equal(title.rows[0].title,'관리자 제목');
await db.exec("update public.venues set location_status='verified'; update public.events set publication_status='published'");
changed = {...event,title:'게시 뒤 변경'};
assert.equal(await call(params(changed)),'review_pending');
title = await db.query("select title from public.events e join public.event_sources s on s.event_id=e.id where s.external_id='PF123456'");
assert.equal(title.rows[0].title,'관리자 제목');
await db.exec("update public.events set publication_status='archived'");
assert.equal(await call(params({...event,title:'보관 뒤 변경'})),'review_pending');
title = await db.query("select title from public.events e join public.event_sources s on s.event_id=e.id where s.external_id='PF123456'");
assert.equal(title.rows[0].title,'관리자 제목');
await assert.rejects(db.query("insert into public.events(title,category,details) values ('형태 누락','performance','{}'::jsonb)"));
await assert.rejects(db.query("insert into public.events(title,category,details) values ('형태 null','performance','{\"performance_form\":null}'::jsonb)"));
await db.query("insert into public.events(title,category,details) values ('기존 분류','indoor_performance','{}'::jsonb)");
await db.exec('reset role');
await db.close();
});
