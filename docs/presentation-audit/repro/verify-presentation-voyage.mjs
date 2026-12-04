import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { withDaylogBrowser } = await import(pathToFileURL(process.cwd() + '/scripts/daylog-browser-fixture.js'));
await withDaylogBrowser(7, async ({ checks:c, origin, fixtures }) => {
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
  await c.waitText(".course-card",/성수의 네 장면/);
  await c.screenshot("four-stop-discover");
  await c.navigate('/shipyard','[data-login]');
  await c.login(1);
  await c.waitFor('[data-preset=cloud]:not([disabled])');
  await c.click('[data-preset=cloud]');
  await c.input('#shipyard-form input[name=name]','성수물결호');
  await c.click('#shipyard-form button[type=submit]');
  await c.waitText('[data-status]',/배를 저장/);
  await c.navigate(path,'[data-start-course]');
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
  const cid=path.split('/').at(-1);
  assert.equal((await request(voyage)).boat.equipment.preset,'cloud');
  assert.equal((await request(voyage)).stops.length,4);
  await c.command('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin});
  await c.resize(390,844);
  await c.screenshot('four-stop-voyage-mobile');
  for(const [i,position] of [3,1,4,2].entries()){
    await c.click('.voyage-stop-list [data-stop="'+position+'"]');
    await c.attachPhoto('#voyage-file','river');
    await c.wait(async()=> (await request(voyage)).visited===i+1,'saved evidence '+position);
    if(i===0){
      await c.command('Page.reload');
      await c.waitFor('#voyage-file');
      assert.equal((await request(voyage)).visited,1);
    }
  }
  await c.waitFor('.voyage-complete');
  assert.equal((await request(voyage)).outcome,'full');
  await c.screenshot('four-stop-complete-mobile');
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
  assert.deepEqual(c.errors,[]);
  console.log('PASS presentation scenarios 2–4: create four stops, media and order, reload, publish, second account reactions, custom boat, GPS denied, reverse photos, auto-complete, My Log and reward evidence');
},{storyCourses:true});
