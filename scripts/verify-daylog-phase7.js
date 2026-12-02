import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(7, async ({ checks, origin, query, users, fixtures, objects }) => {
  const { attachPhoto, checkWidth, click, command, evaluate, input, login, logout, navigate, resize, screenshot, wait, waitFor, waitText } = checks;
  const course = crypto.randomUUID();
  const ids = Array.from({length:3},()=>crypto.randomUUID());
  const paths = ids.map(id=>[users[0].id,course,id+'.webp'].join('/'));
  for (const [index,path] of paths.entries()) {
    await query('postgres',null,"insert into storage.objects values ('daylog-course-images',$1)",[path]);
    objects.set('daylog-course-images/'+path,await readFile(new URL('../public/assets/daylog/'+['seongsu','forest','gallery'][index]+'.webp',import.meta.url)));
  }
  const data = { title:'서울숲에서 성수 전시까지', description:'숲길에서 시작해 사진 전시로 마치는 오후 항해', region:'seongsu',
    themes:['solo','date'], tags:['사진','산책'], cost:18000, estimatedMinutes:120, difficulty:'easy', cover:paths[0], images:[],
    stops:[
      { name:'서울숲 산책길',kind:'산책',address:'서울 성동구',latitude:37.544,longitude:127.056,stayMinutes:35,
        note:'나무가 깊어지는 입구로 들어가요.',menu:'테이크아웃 커피',tips:'오전이 한산해요.',travelMode:'walk',images:paths.slice(1) },
      { name:'성수 사진전',kind:'전시',address:'서울 성동구',latitude:37.48,longitude:127.038,stayMinutes:40,
        note:'사진마다 지나온 길의 기억을 떠올려요.',images:[] },
    ] };
  await query('authenticated',users[0],'select public.daylog_save_course($1,0,$2,true)',[course,JSON.stringify(data)]);
  const detail = '/courses/'+course;
  const editor = '/create-course?id='+course;
  const api = (path, user = 1, method = 'GET', body) => fetch(origin+'/api/daylog'+path,{
    method,headers:{ 'Content-Type':'application/json', ...(user === null ? {} : { Authorization:'Bearer '+[...fixtures.keys()][user] }) },
    body:body === undefined ? undefined : JSON.stringify(body),
  });

  await navigate(editor,'[data-login]');
  await login(0);
  await waitFor('[data-field=estimatedMinutes]');
  assert.equal(await evaluate('document.querySelector("[data-field=estimatedMinutes]").value'),'120');
  await resize(1440,900);
  await screenshot('desktop-editor');
  await click('[data-step="1"]');
  await waitFor('[data-stop="0:menu"]');
  await resize(390,844);
  await screenshot('mobile-editor');
  for (const width of [320,375,390,430,768,1024,1280,1440]) await checkWidth(width,'editor');
  await logout();

  await navigate(detail,'[data-course-story]');
  await waitText('[data-detail-selection]',/서울숲/);
  await evaluate('document.querySelector(\'[data-detail-map] [data-map-stop="1"]\').dispatchEvent(new MouseEvent("click",{bubbles:true}))');
  await waitText('[data-detail-selection]',/성수 사진전/);
  await click('[data-course-stop="0"]');
  await waitText('[data-detail-selection]',/서울숲/);
  await waitText('.course-summary',/2시간/);
  await click('[data-stop-slide="0:1"]');
  assert.equal(await evaluate('document.querySelector(\'[data-stop-slide="0:1"]\').getAttribute("aria-pressed")'),'true');
  await resize(1440,900);
  await screenshot('desktop-course');
  await resize(390,844);
  await screenshot('mobile-course');
  for (const width of [320,375,390,430,768,1024,1280,1440]) await checkWidth(width,'course');

  await resize(1440,900);
  await click('[data-course-story]');
  await waitFor('.story-dialog[open] [data-scene=intro]');
  await click('[data-story=camera]');
  await waitText('[data-story=camera]',/배 중심/);
  await click('[data-story=camera]');
  await waitText('[data-story=camera]',/전체 경로/);
  await screenshot('desktop-story-intro');
  await click('[data-story=play]');
  const progress = () => evaluate('document.querySelector(".story-progress").value');
  const before = await progress();
  await evaluate('new Promise(resolve => setTimeout(resolve, 280))');
  assert.equal(await progress(),before);
  await input('.story-speed select','2');
  await click('[data-story=play]');
  await waitFor('[data-scene=arrival]');
  await screenshot('desktop-story-arrival');
  await waitFor('[data-scene=photo] .story-media img');
  await screenshot('desktop-story-photo');
  await waitFor('[data-scene=travel]');
  await screenshot('desktop-story-travel');
  await waitFor('[data-scene=empty]');
  await screenshot('desktop-story-empty');
  await resize(390,844);
  await click('[data-story=fullscreen]');
  assert.ok(await evaluate('Boolean(document.fullscreenElement || document.querySelector(".sail-story[data-expanded]"))'));
  await screenshot('mobile-story');
  await waitFor('[data-scene=outro]');
  await waitFor('.story-actions:not([hidden]) [data-story=action]');
  await screenshot('mobile-story-outro');
  for (const width of [320,375,390,430,768,1024,1280,1440]) await checkWidth(width,'story');
  await click('[data-story=close]');
  await wait(() => evaluate('!document.querySelector(".story-dialog")'), 'player disposed');

  const recording = process.env.DAYLOG_STORY_RECORD_DIR;
  if (recording) {
    await mkdir(recording,{recursive:true});
    await resize(1440,900);
    await click('[data-course-story]');
    await waitFor('.sail-story');
    const clip = await evaluate('document.querySelector(".sail-story").getBoundingClientRect().toJSON()');
    await input('.story-speed select','2');
    let frame = 0;
    const started = Date.now();
    while (Date.now()-started < 16_000) {
      const { data } = await command('Page.captureScreenshot',{ format:'jpeg',quality:68,
        clip:{ x:clip.x,y:clip.y,width:clip.width,height:clip.height,scale:.55 } });
      await writeFile(recording+'/'+String(++frame).padStart(3,'0')+'.jpg',Buffer.from(data,'base64'));
      if (await evaluate('document.querySelector(".story-stage").dataset.scene === "outro"')) break;
      await delay(150);
    }
    await click('[data-story=close]');
    await wait(() => evaluate('!document.querySelector(".story-dialog")'), 'recording player disposed');
  }

  await login(1);
  await waitFor('[data-start-course]');
  await click('[data-start-course]');
  await waitFor('#voyage-file[multiple]');
  const voyage = await evaluate('location.pathname.split("/").at(-1)');
  await resize(390,844);
  await screenshot('mobile-voyage-progress');
  await click('.voyage-stop-list [data-stop="2"]');
  await attachPhoto('#voyage-file','gallery');
  await waitFor('.voyage-photo-grid img');
  await click('.voyage-stop-list [data-stop="1"]');
  await attachPhoto('#voyage-camera','river');
  await waitFor('.voyage-complete');
  assert.equal((await api('/journals/'+voyage+'/route',null)).status,404);
  await click('[data-view=journal]');
  await waitFor('#journal-form');
  await resize(1440,900);
  await screenshot('desktop-journal');
  await click('[data-sail-replay]');
  await waitFor('[data-story="index:0"]');
  await click('[data-story="index:0"]');
  await wait(() => evaluate('Boolean(document.querySelector(\'.story-media img[src^="blob:"]\')?.naturalWidth)'), 'authorized visit photo');
  await screenshot('desktop-private-replay');
  await click('[data-story=close]');
  await click('[data-view=preview]');
  await click('[data-journal-publish]');
  await wait(() => api('/journals/'+voyage,null).then(r=>r.ok), 'public journal');
  assert.equal((await api('/journals/'+voyage+'/route',null).then(r=>r.json())).route.provider,'osrm');

  await navigate(detail,'[data-course-rating]');
  await input('[data-course-rating] select','5');
  await click('[data-course-rating] [type=submit]');
  await waitText('.course-community',/평점 5\.0 \/ 5/);
  await waitFor(`.course-reviews a[href="/journals/${voyage}"]`);
  await logout();
  await navigate('/journals/'+voyage,'[data-sail-replay]');
  await click('[data-sail-replay]');
  await waitFor('[data-story="index:0"]');
  await click('[data-story="index:0"]');
  await wait(() => evaluate('Boolean(document.querySelector(\'.story-media img[src*="/journals/"]\')?.naturalWidth)'), 'public visit photo');
  await resize(390,844);
  await screenshot('mobile-public-replay');
  await click('[data-story=close]');
  assert.deepEqual(checks.errors,[]);
  console.log('PASS Phase 7 Chrome: map selection, editor and detail responsive layouts, story playback and private/public photos, auto completion and rating');
},{ storyCourses:true });
