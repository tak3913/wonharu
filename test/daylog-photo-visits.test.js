import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';

const id = n => 'aaaaaaaa-0000-4000-a000-' + String(n).padStart(12,'0');
const [author, traveler, course, legacy, voyage, nextVoyage] = [1,2,10,11,12,13].map(id);

test('photo visits upgrade without changing legacy records and keep evidence, completion and journals consistent', async () => {
  const db = await isolatedDatabase({ members:true });
  const as = (role, user = '') => db.exec(`reset role; select set_config('request.jwt.claim.sub','${user}',false); set role ${role}`);
  const call = async (name, args, casts = {}) => (await db.query(
    'select public.daylog_' + name + '(' + args.map((_,i) => '$' + (i+1) + (casts[i] || '')).join(',') + ') as value',args)).rows[0]?.value;
  const start = vid => call('voyage_start',[vid,course,'2026-11-20']);
  const detail = () => call('voyage_detail',[voyage]);
  const visit = (vid, position, revision, status, locate = false) => call('visit_save',
    [vid,position,revision,crypto.randomUUID(),status,'창가 사진',locate,37.544,127.056,10], {1:'::smallint'});
  const reserve = (position, photo, user = traveler, digest = 'a') => call('voyage_photo_reserve_deduplicated',[user,voyage,position,photo,100,digest.repeat(64)],{2:'::smallint'});
  const ready = photo => call('voyage_photo_ready',[traveler,voyage,photo]);
  const store = path => db.query("insert into storage.objects values ('daylog-voyage-photos',$1)",[path]);
  const remove = async photo => {
    const path = await call('voyage_photo_delete',[traveler,voyage,photo,false]);
    if (path) {
      await db.query("delete from storage.objects where bucket_id='daylog-voyage-photos' and name=$1",[path]);
      await call('voyage_photo_delete',[traveler,voyage,photo,true]);
    }
  };
  try {
    await as('authenticated',author);
    const cover = [author,course,id(14)].join('/') + '.webp';
    await db.query("insert into storage.objects values ('daylog-course-images',$1)",[cover]);
    const stops = [1,2].map(n => ({name:'목적지 '+n,kind:'산책',address:'서울 성동구',latitude:37.544,longitude:127.056,stayMinutes:20,images:[]}));
    await call('save_course',[course,0,JSON.stringify({title:'성수 코스',description:'서울 산책',region:'seongsu',themes:['solo'],tags:[],cover,images:[],stops}),true]);
    await as('authenticated',traveler);
    await start(legacy);
    await visit(legacy,1,0,'visited',true);
    await as('postgres');
    await db.exec(await readFile(new URL('../supabase/migrations/20261207_daylog_photo_visits.sql',import.meta.url),'utf8'));
    const migration = await readFile(new URL('../supabase/migrations/20261209_daylog_photo_retry.sql',import.meta.url),'utf8');
    await db.exec(migration);
    const rollback = await readFile(new URL('../supabase/rollback/20261209_daylog_photo_retry.sql',import.meta.url),'utf8');
    await db.exec(rollback);
    await db.exec(migration);
    await db.exec(migration);
    await as('authenticated',traveler);
    const old = await call('voyage_detail',[legacy]);
    assert.equal(old.visitPolicy,'legacy');
    assert.equal(old.stops[0].verification,'verified');
    await call('voyage_status',[legacy,0,id(20),'abandoned']);

    await start(voyage);
    assert.equal((await detail()).gpsEnabled,false);
    assert.deepEqual((await detail()).stops.map(stop => stop.photos),[[],[]]);
    await assert.rejects(visit(voyage,2,0,'visited',true),{code:'22023'});
    await assert.rejects(call('voyage_status',[voyage,0,id(21),'completed']),{code:'22023'});
    await call('voyage_status',[voyage,0,id(22),'paused']);

    await as('service_role');
    await assert.rejects(reserve(2,id(31),author),{code:'P0002'});
    const second = await reserve(2,id(31));
    assert.equal(await ready(id(31)),false);
    await as('authenticated',traveler);
    assert.equal((await detail()).visited,0);
    await as('service_role');
    await store(second);
    assert.equal(await ready(id(31)),true);
    assert.equal(await reserve(2,id(35)),second);
    await store(await reserve(2,id(32),traveler,'b'));
    assert.equal(await ready(id(32)),true);
    await remove(id(31));
    await as('authenticated',traveler);
    assert.equal((await detail()).visited,1);
    assert.equal((await detail()).stops[1].verification,'photo');
    assert.equal((await visit(voyage,2,1,'visited',true)).stops[1].verification,'photo');

    await as('postgres');
    await db.exec("insert into public.daylog_settings values ('voyage_gps_enabled',1)");
    await as('authenticated',traveler);
    assert.equal((await detail()).gpsEnabled,true);
    assert.equal((await visit(voyage,2,2,'visited',true)).stops[1].verification,'verified');

    await as('service_role');
    const first = await reserve(1,id(33));
    await store(first);
    assert.equal(await ready(id(33)),true);
    assert.equal(await reserve(1,id(33)),first);
    assert.equal(await ready(id(33)),true);
    await as('authenticated',traveler);
    const done = await detail();
    assert.equal(done.status,'completed');
    assert.equal(done.outcome,'full');
    assert.equal(done.journal.published,false);
    assert.equal(done.journal.cover,id(33));
    const awardState = async () => {
      const account = await call('community_account',[]);
      return [account.stamps.filter(item=>item.acquiredAt),account.achievements.filter(item=>item.acquiredAt),
        account.items.filter(item=>item.owned)];
    };
    const earned = await awardState();
    assert.ok(earned[0].some(item=>item.voyageId===voyage));
    assert.ok(earned[1].length > 0);
    await as('service_role');
    assert.equal(await reserve(1,id(37)),first);
    assert.equal(await ready(id(33)),true);
    await as('authenticated',traveler);
    assert.deepEqual(await awardState(),earned);
    assert.equal((await detail()).finishedAt,done.finishedAt);
    await start(nextVoyage);

    await as('service_role');
    await remove(id(33));
    await as('authenticated',traveler);
    const partial = await detail();
    assert.equal(partial.status,'completed');
    assert.equal(partial.outcome,'partial');
    assert.equal(partial.visited,1);
    assert.equal(partial.stops[0].verification,null);
    assert.equal(partial.journal.cover,null);
    assert.equal(partial.finishedAt,done.finishedAt);
    assert.equal((await call('voyage_detail',[nextVoyage])).status,'in_progress');

    await as('service_role');
    await store(await reserve(1,id(34)));
    await ready(id(34));
    await as('authenticated',traveler);
    const restored = await detail();
    assert.equal(restored.outcome,'full');
    assert.equal(restored.visited,2);
    assert.equal((await visit(voyage,1,3,'visited')).stops[0].visitNote,'창가 사진');
    await as('authenticated',author);
    assert.equal(await detail(),null);
    await assert.rejects(visit(voyage,1,4,'visited'),{code:'P0002'});
    await assert.rejects(ready(id(34)),{code:'42501'});
    await assert.rejects(reserve(1,id(36)),{code:'42501'});
    await as('postgres');
    await db.exec(rollback);
    await as('authenticated',traveler);
    assert.equal((await detail()).visited,2);
    assert.equal((await detail()).journal.published,false);
  } finally { await db.close(); }
});
