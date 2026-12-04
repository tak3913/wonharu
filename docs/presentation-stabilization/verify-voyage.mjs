import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const events = join(await mkdtemp(join(tmpdir(), 'sailro-browser-events-')), 'events.ndjson');
process.env.SAILRO_EVENTS_FILE = events;
process.env.SAILRO_EVENTS_SINK = 'file';
const { withDaylogBrowser } = await import(pathToFileURL(process.cwd() + '/scripts/daylog-browser-fixture.js'));
await withDaylogBrowser(7, async ({ checks:c, origin, fixtures, flags }) => {
  const request = (path, member=1) => fetch(origin+'/api/daylog'+path,{
    headers:{Authorization:'Bearer '+[...fixtures.keys()][member]},
  }).then(res=>res.json());
  await c.resize(1440,960);
  await c.navigate('/create-course?new=1','[data-login]');
  await c.login(0);
  await c.waitFor('[data-field=title]');
  await c.input('[data-field=title]','발표 연습 · 성수의 네 장면');
  await c.input('[data-field=description]','전시부터 공연까지 네 장소를 돌아보는 성수 항로');
  await c.input('[data-field=region]','seongsu');
  await c.click('[data-theme=date]');
  await c.attachPhoto('[data-upload="cover:0"]','seongsu');
  await c.waitFor('[data-remove-image="cover:0:0"]');
  await c.click('[data-next]');
  const stops=[
    ['사진 전시','전시','gallery'],['빛 카페','카페','seongsu'],
    ['주말 마켓','시장','yeonnam'],['작은 무대','공연','forest'],
  ];
  for(const [i,[name,kind,photo]] of stops.entries()){
    await c.click('[data-manual]');
    await c.input(`[data-stop="${i}:name"]`,name);
    await c.input(`[data-stop="${i}:kind"]`,kind);
    await c.input(`[data-stop="${i}:address"]`,'서울 성동구 성수동 '+(10+i));
    await c.input(`[data-stop="${i}:latitude"]`,String(37.544+i*.002));
    await c.input(`[data-stop="${i}:longitude"]`,String(127.056+i*.002));
    await c.input(`[data-stop="${i}:stayMinutes"]`,'30');
    await c.input(`[data-stop="${i}:note"]`,name+'에서 한 장면 남기기');
    await c.attachPhoto(`[data-upload="stop:${i}"]`,photo);
    await c.waitFor(`[data-remove-image="stop:${i}:0"]`);
  }
  await c.click('[data-manual]');
  await c.waitFor('[data-stop-card="4"]');
  await c.evaluate('window.confirm=()=>true');
  await c.click('[data-delete-stop="4"]');
  await c.wait(()=>c.evaluate('document.querySelectorAll("[data-stop-card]").length===4'),'deleted extra stop');
  await c.click('[data-order="3:-1"]');
  await c.waitText('[data-stop-name="2"]',/작은 무대/);
  await c.click('[data-save]');
  await c.waitText('#draft-status',/서버에 저장됨/);
  await c.screenshot('four-stop-editor');
  const draft=await c.evaluate('location.pathname+location.search');
  await c.command('Page.reload');
  await c.waitFor('[data-field=title]');
  await c.click('[data-next]');
  await c.waitText('[data-stop-name="2"]',/작은 무대/);
  assert.equal(await c.evaluate('document.querySelectorAll("[data-stop-card]").length'),4);
  await c.click('[data-step="2"]');
  await c.click('[data-publish]');
  await c.waitFor('[data-start-course]');
  const path=await c.evaluate('location.pathname');
  await c.logout();
  await c.navigate("/discover",".course-card");
  await c.wait(() => c.evaluate('[...document.querySelectorAll(".course-card")].some(card => card.textContent.includes("성수의 네 장면"))'), 'member course in public catalog');
  await c.screenshot("four-stop-discover");
  await c.navigate('/shipyard','[data-login]');
  await c.login(1);
  await c.waitFor('[data-preset=cloud]:not([disabled])');
  await c.click('[data-preset=cloud]');
  await c.input('#shipyard-form input[name=name]','성수물결호');
  await c.input('#shipyard-form select[name=hull_color]','hull-ivory');
  await c.click('#shipyard-form button[type=submit]');
  await c.waitText('[data-status]',/배를 저장/);
  await c.command('Page.reload');
  await c.waitFor('[data-preset=cloud][aria-pressed=true]');
  assert.equal(await c.evaluate('document.querySelector("[name=hull_color]").value'),'hull-ivory');
  const slug=path.split('/').at(-1);
  flags.storyFailure = true;
  await c.navigate('/','#sl-popular-title');
  await c.checkWidth(390,'mobile recommendations');
  await c.checkWidth(1440,'desktop recommendations');
  await c.click('#sl-member-courses [data-story="' + slug + '"]');
  await c.waitFor('.story-dialog[open] [data-story=next]');
  for (let i=0;i<8;i++) {
    if (await c.evaluate('!!document.querySelector(".story-actions:not([hidden]) [data-story=action]")')) break;
    await c.click('[data-story=next]');
  }
  await c.waitText('.story-actions [data-story=action]',/내 배로 출항 준비/);
  await c.click('[data-story=action]');
  await c.waitFor('#course-departure [data-start-course]');
  assert.equal(await c.evaluate('location.pathname'),path);
  await c.waitText('[data-course-community]',/불러오지 못했어요/);
  await c.click('[data-review-retry]');
  await c.waitText('[data-course-community]',/아직 등록된 평점이 없어요/);
  await c.click('[data-reaction=like]');
  await c.waitFor('[data-reaction=like][aria-pressed=true]:not([disabled])');
  await c.click('[data-reaction=bookmark]');
  await c.waitFor('[data-reaction=bookmark][aria-pressed=true]:not([disabled])');
  await c.screenshot('four-stop-detail');
  await c.click('[data-course-story]');
  await c.waitFor('.story-dialog[open] .sail-story');
  await c.click('[data-story=close]');
  await c.click('[data-start-course]');
  await c.waitFor('#voyage-file[multiple]');
  await c.waitText('.voyage-title',/성수물결호/);
  const voyage=await c.evaluate('location.pathname');
  const boot = await request(voyage);
  assert.equal(boot.boat.equipment.preset,'cloud');
  assert.equal(boot.boat.equipment.hull_color,'hull-ivory');
  assert.equal(boot.gpsEnabled,false);
  assert.equal((await request(voyage)).stops.length,4);
  await c.command('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin});
  await c.resize(390,844);
  await c.screenshot('four-stop-voyage-mobile');
  for(const [i,position] of [3,1,4,2].entries()){
    await c.click('.voyage-stop-list [data-stop="'+position+'"]');
    await c.attachPhoto(i===2?'#voyage-camera':'#voyage-file','river');
    await c.wait(async()=> (await request(voyage)).visited===i+1,'saved evidence '+position);
    if(i===0){
      await c.command('Page.reload');
      await c.waitFor('#voyage-file');
      assert.equal((await request(voyage)).visited,1);
      await c.click('.voyage-stop-list [data-stop="3"]');
      await c.attachPhoto('#voyage-file','river');
      await c.waitFor('#voyage-file:not([disabled])');
      assert.equal((await request(voyage)).stops[2].photos.length,1);
      await c.logout();
      await c.login(1);
      await c.navigate(voyage,'#voyage-file');
      await c.waitText('.voyage-title',/성수물결호/);
      assert.equal((await request(voyage)).visited,1);
    }
  }
  await c.waitFor('.voyage-complete');
  const finished=await request(voyage);
  assert.equal(finished.outcome,'full');
  assert.equal(finished.stops[2].photos.length,1);
  assert.ok(finished.journal);
  assert.equal((await fetch(origin+'/api/daylog'+voyage,{
    headers:{Authorization:'Bearer '+[...fixtures.keys()][0]},
  })).status,404);
  await c.screenshot('four-stop-complete-mobile');
  assert.equal((await fetch(origin+'/api/daylog/journals/'+voyage.split('/').at(-1))).status,404);
  await c.click('[data-view=journal]');
  await c.input('#journal-form input[name=title]','성수 네 장면 항해일지');
  await c.click('#journal-form [data-view=preview]');
  await c.click('[data-journal-publish]');
  await c.wait(async()=> (await request(voyage)).journal.published,'journal published');
  const journal=await fetch(origin+'/api/daylog/journals/'+voyage.split('/').at(-1));
  assert.equal(journal.status,200);
  assert.equal((await journal.json()).title,'성수 네 장면 항해일지');
  await c.navigate('/my-log?tab=completed','.log-list');
  await c.waitText('.log-list',/성수의 네 장면/);
  await c.screenshot('four-stop-my-log-mobile');
  await c.navigate('/collection','.stamp-grid');
  await c.waitFor('.stamp-owned');
  await c.screenshot('four-stop-stamps-mobile');
  await c.click('[data-collection=achievements]');
  await c.waitText('.achievement-list',/첫 출항/);
  const account=await request('/community/account');
  assert.ok(account.stamps.some(s=>s.voyageId===voyage.split('/').at(-1)));
  assert.ok(account.achievements.some(a=>a.acquiredAt));
  await c.screenshot('four-stop-achievements-mobile');
  await c.wait(async () => {
    const rows=(await readFile(events,'utf8')).trim().split('\n').map(line=>JSON.parse(line))
      .filter(row=>row.course_id===slug && row.props.flow==='voyage');
    return ['trip_start','stop_check','trip_complete','journal_publish'].every(name=>rows.some(row=>row.name===name));
  },'voyage funnel received events');
  const records=(await readFile(events,'utf8')).trim().split('\n').map(line=>JSON.parse(line))
    .filter(row=>row.course_id===slug && row.props.flow==='voyage');
  assert.deepEqual(Object.fromEntries(['trip_start','stop_check','trip_complete','journal_publish']
    .map(name=>[name,records.filter(record=>record.name===name).length])),
  {trip_start:1,stop_check:4,trip_complete:1,journal_publish:1});
  const suggested=(await fetch(origin+'/api/sailro/courses').then(response=>response.json())).courses.find(course=>course.source==='curated');
  await c.navigate(suggested.detailUrl,'[data-sl-course]');
  assert.equal(await c.evaluate('document.querySelector("main a[href^=\'/trip/\']")'),null);
  await c.navigate('/trip/'+suggested.slug,'[data-trip-complete]');
  await c.waitText('.sl-trip-progress',/^0\//);
  await c.click('[data-check]');
  await c.waitText('.sl-trip-progress',/^1\//);
  await c.click('[data-trip-complete]');
  await c.waitText('.sl-trip-progress',/완료했어요/);
  await c.command('Page.reload');
  await c.waitText('.sl-trip-progress',/완료했어요.*1\//);
  await c.waitFor('[data-check][disabled]');
  assert.deepEqual(c.errors,[]);
  console.log('PASS Phase B scenarios B–D: create four stops, media and order, reload, publish, second account reactions, custom boat, GPS denied, reverse photos, auto-complete, My Log, reward evidence, public journal and analytics');
},{storyCourses:true});
