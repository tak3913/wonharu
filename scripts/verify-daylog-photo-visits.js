import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(7, async ({ checks, origin, query, users, fixtures, objects }) => {
  const { attachPhoto, checkWidth, click, command, evaluate, input, login, logout, navigate, wait, waitFor, waitText } = checks;
  const course = crypto.randomUUID();
  const journey = crypto.randomUUID();
  const cover = [users[0].id,course,crypto.randomUUID()+'.webp'].join('/');
  const introductionPhoto = [users[0].id,course,crypto.randomUUID()+'.webp'].join('/');
  await query('postgres',null,"insert into storage.objects values ('daylog-course-images',$1), ('daylog-course-images',$2)",[cover,introductionPhoto]);
  objects.set('daylog-course-images/'+cover,await readFile(new URL('../public/assets/daylog/seongsu.webp',import.meta.url)));
  objects.set('daylog-course-images/'+introductionPhoto,await readFile(new URL('../public/assets/daylog/forest.webp',import.meta.url)));
  const stops = [
    { name:'서울숲 산책길',kind:'산책',address:'서울 성동구',latitude:37.544,longitude:127.056,stayMinutes:20,images:[introductionPhoto] },
    { name:'성수 사진전',kind:'전시',address:'서울 성동구',latitude:37.48,longitude:127.038,stayMinutes:30,images:[] },
  ];
  const data = { title:'퇴근 후 성수 여행', description:'사진으로 남긴 여행', region:'seongsu', themes:['solo'], tags:[], cover, images:[], stops };
  await query('authenticated',users[0],'select public.daylog_save_course($1,0,$2,true)',[course,JSON.stringify(data)]);
  const api = (path, as = 1, method = 'GET', body, contentType = 'application/json') => fetch(origin+'/api/daylog'+path,{
    method,headers:{ 'Content-Type':contentType, ...(as === null ? {} : { Authorization:'Bearer '+[...fixtures.keys()][as] }) },
    body:body === undefined || contentType !== 'application/json' ? body : JSON.stringify(body),
  });
  const path = '/voyages/'+journey;
  const detail = async () => (await api(path)).json();
  const choose = number => click('.voyage-stop-list [data-stop="'+number+'"]');
  const count = n => wait(() => evaluate('document.querySelectorAll(".voyage-photo-grid img").length === '+n), n+' ready photos');

  const started = await api('/voyages',1,'POST',{ id:journey, courseId:course, date:'2026-11-20' });
  assert.equal(started.status,200,await started.text());
  await command('Browser.setPermission', { permission:{name:'geolocation'}, setting:'denied', origin });
  await navigate(path,'[data-login]');
  await login(1);
  await waitFor('#voyage-file[multiple]');
  assert.equal(await evaluate('navigator.permissions.query({name:"geolocation"}).then(p => p.state)'), 'denied');
  assert.equal(await evaluate('document.querySelector("#voyage-camera").getAttribute("capture")'),'environment');
  assert.equal(await checks.visible('[data-gps], [data-visit="visited"]'),false);
  assert.deepEqual((await detail()).stops.map(stop=>stop.photos),[[],[]]);

  await choose(2);
  await attachPhoto('#voyage-file',['gallery','forest']);
  await waitFor('[data-photo-retry]');
  const failed = await detail();
  assert.equal(failed.stops[1].status,'pending');
  assert.equal(failed.stops[1].pendingPhotos.length,1);
  assert.equal(failed.visited,0);
  await click('[data-photo-retry]');
  await count(2);
  assert.equal((await detail()).stops[1].verification,'photo');
  assert.equal((await detail()).visited,1);
  await waitFor('.voyage-boat-marker.sailing');
  await click('[data-photo-delete]');
  await count(1);
  assert.equal((await detail()).visited,1);
  await click('[data-photo-delete]');
  await count(0);
  assert.equal((await detail()).visited,0);
  await attachPhoto('#voyage-file','river');
  await count(1);
  assert.equal((await detail()).visited,1);

  await command('Page.reload');
  await waitFor('#voyage-file');
  assert.equal((await detail()).stops[1].status,'visited');
  await logout();
  await navigate(path,'[data-login]');
  await login(1);
  await waitFor('#voyage-camera');
  assert.equal((await detail()).visited,1);

  await choose(1);
  await attachPhoto('#voyage-camera','seongsu');
  await waitFor('.voyage-complete');
  const completed = await detail();
  assert.equal(completed.status,'completed');
  assert.equal(completed.outcome,'full');
  assert.equal(completed.journal.published,false);
  assert.equal((await api('/journals/'+journey,null)).status,404);
  await click('[data-replay]');
  await waitText('[data-replay-status]',/끝났어요/);

  await click('[data-view=photos]');
  await choose(2);
  await click('[data-photo-delete]');
  await count(0);
  assert.equal((await detail()).outcome,'partial');
  await attachPhoto('#voyage-file','gallery');
  await count(1);
  assert.equal((await detail()).outcome,'full');
  await input('#visit-note','여행을 마치고 추가한 기록');
  await waitText('#voyage-notice',/서버에 저장/);
  assert.equal((await detail()).stops[1].visitNote,'여행을 마치고 추가한 기록');
  const other = 0;
  const lastPhoto = (await detail()).stops[1].photos[0];
  assert.equal((await api(path,other)).status,404);
  assert.equal((await api(path+'/photos/'+lastPhoto,other,'DELETE')).status,404);
  const file = await readFile(new URL('../public/assets/daylog/river.webp',import.meta.url));
  assert.equal((await api(path+'/stops/2/photos/'+crypto.randomUUID(),other,'PUT',file,'image/webp')).status,404);
  assert.equal((await api(path+'/photos/'+lastPhoto+'.webp',other)).status,404);

  await click('[data-view=voyage]');
  await click('[data-view=journal]');
  await waitFor('.journal-route .voyage-segments path');
  await waitFor('.journal-stops img[data-voyage-image]');
  await checkWidth(390,'mobile journal');
  await click('[data-view=preview]');
  await click('[data-journal-publish]');
  const publicPath = '/journals/'+journey;
  await wait(() => api(publicPath,null).then(r=>r.ok),'journal publication');
  const published = await api(publicPath,null).then(r=>r.json());
  assert.doesNotMatch(JSON.stringify(published),new RegExp(introductionPhoto.split('/').at(-1).slice(0,-5)));
  await logout();
  await navigate(publicPath,'.journal-route');
  const pins = await evaluate('[...document.querySelectorAll(".journal-route .voyage-pin text")].map(pin=>pin.textContent)');
  assert.deepEqual(pins,['1','2']);
  await click('[data-replay]');
  await waitText('[data-replay-status]',/끝났어요/);
  assert.equal(await evaluate('document.querySelectorAll(".journal-stops img").length'),2);
  assert.deepEqual(checks.errors,[]);
  console.log('PASS photo visits in Chrome: denied GPS, retrospective batch, reverse order, failed upload, deletion/re-upload, resume, ownership, journal and replay');
});
