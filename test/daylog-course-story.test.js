import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isolatedDatabase } from '../scripts/daylog-test-database.js';

const id = n => 'aaaaaaaa-0000-4000-a000-' + String(n).padStart(12,'0');
const [creator, traveler, course, voyage] = [1,2,30,31].map(id);

test('story metadata follows the public revision; casual ratings and private journals stay protected', async () => {
  const database = await isolatedDatabase({ storyCourses:true });
  const as = (role, user = '') => database.exec(`reset role; select set_config('request.jwt.claim.sub','${user}',false); set role ${role}`);
  const call = async (name,args,casts = {}) => (await database.query('select public.daylog_' + name + '(' +
    args.map((_,i) => '$'+ (i+1) + (casts[i] || '')).join(',') + ') as value',args)).rows[0]?.value;
  const cover = [creator,course,id(32)+'.webp'].join('/');
  const routes = [1,2].map(n => ({ name:'목적지 '+n, kind:'산책', address:'서울 성동구', latitude:37.54+n*.001,
    longitude:127.05+n*.001, stayMinutes:20, menu:'공개 메뉴', tips:'오전 추천', travelMode:'walk', images:[] }));
  const draft = { title:'성수 항해', description:'지도 위 성수 여행', region:'seongsu', themes:['solo'],
    tags:[], estimatedMinutes:90, difficulty:'easy', cover, images:[], stops:routes };
  const publicCourse = () => call('public_courses',[course]);
  const community = () => call('course_story_journals',[course]);
  const rating = score => call('course_story_rate',[course,score]);
  try {
    await as('authenticated',creator);
    await database.query("insert into storage.objects values ('daylog-course-images',$1)",[cover]);
    assert.equal((await call('save_course',[course,0,draft,true])).liveRevision,1);
    const update = { ...draft, estimatedMinutes:100, stops:routes.map(stop => ({...stop, menu:'비공개 메뉴'})) };
    await assert.rejects(call('save_course_base',[course,1,update,true]),{code:'42501'});
    await call('save_course',[course,1,update,false]);
    await assert.rejects(call('save_course',[course,2,{...update,estimatedMinutes:2000},true]),{code:'22023'});
    await assert.rejects(call('save_course',[course,2,{...update,stops:[{...routes[0],travelMode:'fake'},routes[1]]},true]),{code:'22023'});
    assert.equal((await call('owner_courses',[course])).revision,2);
    await as('anon');
    const original = await publicCourse();
    assert.equal(original.estimatedMinutes,90);
    assert.equal(original.stops[0].menu,'공개 메뉴');
    assert.equal(original.stops[0].travelMode,'walk');
    assert.equal(original.cover,id(32)+'.webp');
    assert.deepEqual((await community()).journals,[]);
    await assert.rejects(rating(5),{code:'42501'});
    await as('authenticated',traveler);
    await assert.rejects(rating(5),{code:'PT403'});
    await call('voyage_start',[voyage,course,null]);
    await as('service_role');
    for (const position of [1,2]) {
      const photo = id(40+position);
      const path = await call('voyage_photo_reserve',[traveler,voyage,position,photo,100,'a'.repeat(64)],{2:'::smallint'});
      await database.query("insert into storage.objects values ('daylog-voyage-photos',$1)",[path]);
      await call('voyage_photo_ready',[traveler,voyage,photo]);
    }
    await as('authenticated',traveler);
    assert.equal((await rating(5)).ownScore,5);
    assert.equal((await rating(4)).ratings.average,4);
    assert.equal((await community()).ratings.count,1);
    assert.deepEqual((await community()).journals,[]);
    await call('journal_save',[voyage,0,id(50),'나의 성수 항해','공개 후기',id(41),true]);
    await as('anon');
    assert.equal((await community()).ownScore,null);
    assert.deepEqual((await community()).journals.map(item=>item.id),[voyage]);
    assert.equal((await call('public_journal',[voyage])).plan.length,2);
    await assert.rejects(database.query('select * from public.daylog_course_ratings'),{code:'42501'});
    await as('authenticated',creator);
    await call('course_status',[course,2,'private']);
    await as('anon');
    assert.equal(await community(),null);
    assert.equal((await call('public_journal',[voyage])).plan,undefined);
    await as('postgres');
    await database.exec(await readFile(new URL('../supabase/rollback/20261208_daylog_course_story.sql',import.meta.url),'utf8'));
    await as('authenticated',creator);
    assert.equal((await call('owner_courses',[course])).data.estimatedMinutes,100);
    await as('anon');
    assert.equal((await call('public_journal',[voyage])).title,'나의 성수 항해');
    await as('postgres');
    await database.exec(await readFile(new URL('../supabase/rollback/20261207_daylog_photo_visits.sql',import.meta.url),'utf8'));
    await as('authenticated',traveler);
    assert.equal((await call('voyage_detail',[voyage])).visited,2);
    assert.equal((await call('voyage_detail',[voyage])).visitPolicy,undefined);
    await as('postgres');
    for (const migration of ['20261207_daylog_photo_visits.sql','20261208_daylog_course_story.sql']) {
      await database.exec(await readFile(new URL('../supabase/migrations/'+migration,import.meta.url),'utf8'));
    }
    assert.equal((await database.query('select score from public.daylog_course_ratings')).rows[0].score,4);
    await as('authenticated',traveler);
    assert.equal((await call('voyage_detail',[voyage])).visitPolicy,'photo');
  } finally { await database.close(); }
});
