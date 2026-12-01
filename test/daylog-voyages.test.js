import assert from 'node:assert/strict';
import test from 'node:test';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';
import { safeReturnPath } from '../public/js/auth-client.js';
import { voyageMap } from '../public/js/daylog/voyage-map.js';

const userA = 'aaaaaaaa-0000-4000-a000-000000000001';
const userB = 'aaaaaaaa-0000-4000-a000-000000000002';
const id = number => 'aaaaaaaa-0000-4000-a000-' + String(number).padStart(12,'0');
const course = id(11), photoA = id(12), photoB = id(13), journey = id(21);
const asset = (owner, parent, photo) => owner + '/' + parent + '/' + photo + '.webp';
const cover = asset(userA,course,photoA);
const stops = [
  { name:'서울숲 남문',kind:'산책',address:'서울 성동구',latitude:37.544,longitude:127.056,stayMinutes:20,images:[] },
  { name:'성수 전시관',kind:'전시',address:'서울 성동구',latitude:37.548,longitude:127.05,stayMinutes:40,images:[] },
];
const data = { title:'성수의 여름',description:'',region:'seongsu',themes:['solo'],tags:[],cover,images:[],stops };

test('항해의 소유권·스냅샷·재시도·사진·위치·공개와 완주 집계를 검증한다', async () => {
  const db = await isolatedDatabase({ voyages:true });
  const as = (role, uid = '') => db.exec(`reset role; set request.jwt.claim.sub = '${uid}'; set role ${role}`);
  const run = async (sql, args = []) => (await db.query(sql,args)).rows[0]?.value;
  const authA = () => as('authenticated',userA);
  const authB = () => as('authenticated',userB);
  const put = (rev, payload = data) => run('select public.daylog_save_course($1,$2,$3,true) as value',[course,rev,JSON.stringify(payload)]);
  const start = (vid = journey, target = course, date = null) => run('select public.daylog_voyage_start($1,$2,$3) as value',[vid,target,date]);
  const detail = (vid = journey) => run('select public.daylog_voyage_detail($1) as value',[vid]);
  const account = () => run('select public.daylog_voyage_account() as value');
  const status = (vid, revision, writeId, state) => run('select public.daylog_voyage_status($1,$2,$3,$4) as value',[vid,revision,id(writeId),state]);
  const visit = (vid, position, revision, writeId, state, note = '', locate = false, accuracy = null) =>
    run('select public.daylog_visit_save($1,$2::smallint,$3,$4,$5,$6,$7,$8,$9,$10) as value', [
      vid,position,revision,id(writeId),state,note,locate,accuracy === null ? null : stops[position-1].latitude,
      accuracy === null ? null : stops[position-1].longitude,accuracy,
    ]);
  const journal = (revision,writeId,published,photo = photoB) => run(
    'select public.daylog_journal_save($1,$2,$3,$4,$5,$6,$7) as value',[journey,revision,id(writeId),'성수 항해 앨범','다음에 또 찾아올 곳',photo,published]);
  const publicJournal = () => run('select public.daylog_public_journal($1) as value',[journey]);
  const photoAccess = user => run('select public.daylog_voyage_photo_access($1,$2,$3) as value',[user,journey,photoB]);
  const originalAccess = () => run('select public.daylog_public_image_path($1,$2) as value',[course,photoA+'.webp']);
  const reserve = (photo = photoB, owner = userB) => run('select public.daylog_voyage_photo_reserve($1,$2,2::smallint,$3,$4,$5) as value',
    [owner,journey,photo,100,'a'.repeat(64)]);
  const ready = photo => run('select public.daylog_voyage_photo_ready($1,$2,$3) as value',[userB,journey,photo]);
  const completions = () => run('select public.daylog_public_courses($1) as value',[course]);
  try {
    await authA();
    assert.equal((await account()).boat.name,'나의 첫 돛단배');
    assert.equal((await account()).started,0);
    assert.equal((await run('select public.daylog_boat_update($1,$2) as value',['항해의 시작','white'])).boat.design,'white');
    await db.query("insert into storage.objects values ('daylog-course-images',$1)",[cover]);
    assert.equal((await put(0)).revision,1);
    await authB();
    assert.equal(await run('select public.daylog_schedule($1,$2) as value',[course,'2026-12-05']),true);
    assert.deepEqual(await start(journey,course,'2026-12-05'),{ id:journey,existing:false });
    assert.equal((await detail()).scheduleDate,'2026-12-05');
    assert.equal((await detail()).expectedMinutes,60);
    assert.equal((await detail()).courseRevision,1);
    assert.deepEqual(await start(),{ id:journey,existing:false });
    assert.deepEqual(await start(id(22)),{ id:journey,existing:true });
    assert.equal((await account()).started,1);
    await assert.rejects(status(journey,0,30,'completed'),{code:'22023'});
    assert.equal((await visit(journey,2,0,31,'visited','먼저 들른 전시',true,200)).stops[1].verification,'unavailable');
    assert.equal((await visit(journey,2,0,31,'visited','먼저 들른 전시',true,200)).stops[1].revision,1);
    await assert.rejects(visit(journey,2,0,32,'visited'),{code:'40001'});
    assert.equal((await visit(journey,2,1,33,'pending')).stops[1].visitedAt,null);
    assert.equal((await visit(journey,2,2,34,'visited','푸른 빛이 좋았어요',true,12)).stops[1].verification,'verified');
    assert.equal((await status(journey,0,35,'paused')).status,'paused');
    await assert.rejects(visit(journey,1,0,36,'visited'),{code:'40001'});
    await authA();
    assert.equal(await detail(),null);
    await assert.rejects(visit(journey,1,0,36,'visited'),{code:'P0002'});
    await authB();
    assert.equal((await detail()).status,'paused');
    assert.equal((await status(journey,1,37,'in_progress')).status,'in_progress');
    assert.equal((await visit(journey,1,0,38,'visited','숲길을 걸었어요')).stops[0].verification,'manual');
    assert.equal(await publicJournal(),null);
    await assert.rejects(db.query('select * from public.voyage_stops'),{code:'42501'});
    await assert.rejects(reserve(),{code:'42501'});
    assert.deepEqual((await db.query("select name from storage.objects where bucket_id='daylog-voyage-photos'")).rows,[]);
    await as('service_role');
    await assert.rejects(reserve(photoB,userA),{code:'P0002'});
    assert.equal(await originalAccess(),cover);
    const path = await reserve();
    assert.equal(path,asset(userB,journey,photoB));
    assert.equal(await reserve(),path);
    assert.equal(await ready(photoB),false);
    assert.equal(await photoAccess(null),null);
    await db.query("insert into storage.objects values ('daylog-voyage-photos',$1)",[path]);
    assert.equal(await ready(photoB),true);
    const secondary = id(14);
    const secondaryPath = await reserve(secondary);
    await db.query("insert into storage.objects values ('daylog-voyage-photos',$1)",[secondaryPath]);
    assert.equal(await ready(secondary),true);
    assert.equal(await photoAccess(userB),path);
    assert.equal(await photoAccess(userA),null);
    const more = [id(15),id(16),id(17)];
    for (const photo of more) await reserve(photo);
    await assert.rejects(reserve(id(18)),{code:'22023'});
    for (const photo of more) {
      await run('select public.daylog_voyage_photo_delete($1,$2,$3,false) as value',[userB,journey,photo]);
      await run('select public.daylog_voyage_photo_delete($1,$2,$3,true) as value',[userB,journey,photo]);
    }
    await authB();
    assert.deepEqual((await run('select public.daylog_voyage_photo_order($1,2::smallint,$2) as value',[journey,[secondary,photoB]])).stops[1].photos,[secondary,photoB]);
    const done = await status(journey,2,51,'completed');
    assert.equal(done.outcome,'full');
    assert.equal(done.journal.published,false);
    assert.equal((await status(journey,2,51,'completed')).outcome,'full');
    assert.equal((await completions()).completions,1);
    await assert.rejects(visit(journey,1,1,52,'skipped'),{code:'40001'});
    await as('service_role');
    await assert.rejects(run('select public.daylog_voyage_photo_delete($1,$2,$3,false) as value',[userB,journey,photoB]),{code:'40001'});
    await authB();
    assert.equal((await journal(0,53,true)).journal.published,true);
    await as('anon');
    const visible = await publicJournal();
    assert.equal(visible.title,'성수 항해 앨범');
    assert.equal(visible.courseSlug,course);
    assert.deepEqual(visible.stops.map(stop => stop.name),['성수 전시관','서울숲 남문']);
    assert.doesNotMatch(JSON.stringify(visible),/visitedAt|verification|latitude|longitude|file_bytes|user_id/);
    await assert.rejects(photoAccess(null),{code:'42501'});
    await as('service_role');
    assert.equal(await photoAccess(null),path);
    await authA();
    const newCover = asset(userA,course,id(19));
    await db.query("insert into storage.objects values ('daylog-course-images',$1)",[newCover]);
    await put(1,{...data,cover:newCover,title:'수정 코스',stops:[stops[1],stops[0]]});
    await db.query("delete from storage.objects where bucket_id='daylog-course-images' and name=$1",[cover]);
    await run('select public.daylog_course_status($1,$2,$3) as value',[course,2,'private']);
    await as('service_role');
    assert.equal(await originalAccess(),null);
    assert.equal(await photoAccess(null),path);
    await authB();
    assert.equal((await detail()).stops[0].name,stops[0].name);
    assert.equal((await detail()).courseRevision,1);
    assert.equal((await publicJournal()).courseSlug,null);
    assert.equal((await publicJournal()).courseTitle,data.title);
    await assert.rejects(start(id(22)),{code:'P0002'});
    assert.equal((await journal(1,54,false)).journal.published,false);
    await as('anon');
    assert.equal(await publicJournal(),null);
    await as('service_role');
    assert.equal(await photoAccess(null),null);
    assert.equal(await photoAccess(userB),path);
    await authA();
    await run('select public.daylog_course_status($1,$2,$3) as value',[course,3,'published']);
    await authB();
    const repeat = id(22);
    assert.equal((await start(repeat)).id,repeat);
    await visit(repeat,1,0,55,'visited','',true);
    await visit(repeat,2,0,56,'skipped');
    assert.equal((await status(repeat,0,57,'completed')).outcome,'partial');
    assert.equal((await completions()).completions,1);
    assert.equal((await account()).full,1);
    assert.equal((await account()).started,2);
  } finally { await db.close(); }
});

test('항해 지도 2·4·8·12개 마커와 로그인 복귀 경로를 제공한다', () => {
  for (const size of [2,4,8,12]) {
    const marker = Array.from({length:size},(_,i)=>({position:i+1,status:['visited','skipped','pending'][i%3]}));
    const map = voyageMap(marker,{design:'ocean'},2,1);
    assert.equal((map.html.match(/class="voyage-pin/g) || []).length,size);
    assert.equal(map.active,size===2 ? 2 : 3);
    assert.match(map.html,/sailing/);
  }
  assert.equal(safeReturnPath('/voyages/'+journey+'?view=journal','https://example.test'),'/voyages/'+journey+'?view=journal');
});
