import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupRoute, routeUsage, searchPlaces } from '../lib/daylog-places.js';
import { renderMap } from '../public/js/daylog/map.js';

const stops = [
  { name: '서울숲', latitude: 37.544, longitude: 127.056 },
  { name: '성수 전시관', latitude: 37.48, longitude: 127.038 },
];

test('OSRM 도보 요청을 합치고 성공 결과만 재사용하며 미지원 교통수단을 건너뛴다', async t => {
  const previous = process.env.DAYLOG_OSRM_URL;
  process.env.DAYLOG_OSRM_URL = 'https://routing.example.test/';
  t.after(() => {
    if (previous === undefined) delete process.env.DAYLOG_OSRM_URL;
    else process.env.DAYLOG_OSRM_URL = previous;
  });
  const before = routeUsage();
  const mocked = t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url.pathname,/\/route\/v1\/foot\/127\.056,37\.544;127\.038,37\.48$/);
    return Response.json({ routes: [{
      geometry: { coordinates: [[127.056,37.544],[127.038,37.48]] },
      duration: 1201, distance: 550, legs: [{ duration: 1201, distance: 550 }],
    }] });
  });
  assert.equal(await lookupRoute(stops,{mode:'drive'}),null);
  assert.equal(await lookupRoute(stops,{mode:'transit'}),null);
  const [route, same] = await Promise.all([lookupRoute(stops),lookupRoute(stops)]);
  assert.deepEqual(route,same);
  assert.deepEqual(await lookupRoute(stops),route);
  assert.equal(mocked.mock.callCount(),1);
  assert.deepEqual(route.legs,[{travelMinutes:21,distanceMeters:550}]);
  assert.equal(routeUsage().requests-before.requests,1);
  assert.equal(routeUsage().shared-before.shared,1);
  assert.equal(routeUsage().cacheHits-before.cacheHits,1);

  const other = [{...stops[0],latitude:36},stops[1]];
  mocked.mock.mockImplementationOnce(async () => Response.json({ routes: [{geometry:{coordinates:[null,1]}}] }),1);
  mocked.mock.mockImplementationOnce(async () => Response.json({ routes: [{
    geometry:{coordinates:[[127.056,36],[127.038,37.48]]},duration:1,distance:1,
  }] }),2);
  assert.equal(await lookupRoute(other),null);
  assert.equal((await lookupRoute(other)).distanceMeters,1);
  assert.equal(mocked.mock.callCount(),3);
});

test('외부 검색 장애 시 등록된 장소를 반환한다', async t => {
  const previous = process.env.DAYLOG_NOMINATIM_URL;
  process.env.DAYLOG_NOMINATIM_URL = 'https://geocode.example.test/';
  t.after(() => {
    if (previous === undefined) delete process.env.DAYLOG_NOMINATIM_URL;
    else process.env.DAYLOG_NOMINATIM_URL = previous;
  });
  t.mock.method(globalThis, 'fetch', async () => new Response(null,{status:429}));
  const result = await searchPlaces('서울숲',{catalog:async()=>[stops[0]]});
  assert.equal(result.places[0].name,'서울숲');
  assert.equal(result.providerUnavailable,true);
});

test('좌표 및 경로 데이터에 따라 실제 도보 경로, 직선 대체, 방문 순서 문구를 구분한다', () => {
  assert.match(renderMap({stops,route:null}),/직선 연결 · 실제 이동 경로 미확인/);
  assert.match(renderMap({stops:[{name:'좌표 없음'},stops[1]],route:null}),/방문 순서 예시/);
  assert.match(renderMap({stops,route:{points:[[127.056,37.544],[127.038,37.48]],travelMinutes:19}}),/OSRM 도보 경로 · 예상 이동 시간 19분/);
  assert.doesNotMatch(renderMap({stops,route:{points:[[127.056,37.544],null]}}),/OSRM/);
});
