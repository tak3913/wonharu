import assert from 'node:assert/strict';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(5, async ({ checks, fixtures, origin }) => {
  const { evaluate, navigate, wait } = checks;
  await navigate('/discover','#course-keyword');
  await evaluate(`(async () => {
    const { mountMap } = await import('/js/daylog/map.js');
    const host = document.createElement('div');
    document.body.prepend(host);
    const recorded = { picks:[], selects:[], searches:[], maps:0, markers:0, routes:0, relayout:0 };
    const stops = [
      { name:'서울숲', latitude:37.544, longitude:127.056, image:'/assets/daylog/seongsu.webp' },
      { name:'사진전', latitude:37.48, longitude:127.038 },
    ];
    const route = { points:[[127.056,37.544],[127.038,37.48]], travelMinutes:26 };
    const fallback = mountMap(host,{
      onPick:point=>recorded.picks.push(point), onSelect:index=>{
        recorded.selects.push(index);
        fallback.update({selected:index});
      },
      onSearchSelect:index=>recorded.searches.push(index),
    });
    const svg = host.querySelector('svg');
    const point = new DOMPoint(200,105).matrixTransform(svg.getScreenCTM());
    svg.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:point.x,clientY:point.y}));
    fallback.update({stops,route,selected:0,searchResults:[{name:'성수',latitude:37.54,longitude:127.05}]});
    const second = host.querySelector('[data-map-stop="1"]');
    second.focus();
    second.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    recorded.focus = document.activeElement.dataset.mapStop;
    host.querySelector('[data-map-search="0"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
    recorded.fallback = {
      selected: host.querySelector('[data-map-stop="1"]').getAttribute('aria-pressed'),
      summary: host.querySelector('figcaption').textContent,
    };
    fallback.dispose();

    // Substitute SDK classes to observe map lifecycle without an external Kakao request.
    const listeners = new Map();
    class LatLng {
      constructor(latitude, longitude) { Object.assign(this,{latitude,longitude}); }
      getLat() { return this.latitude; }
      getLng() { return this.longitude; }
    }
    class MapDouble {
      constructor() { recorded.maps++; }
      relayout() { recorded.relayout++; }
      setCenter() {}
      setLevel() {}
      setBounds() {}
    }
    class Overlay {
      constructor({content}) { recorded.markers++; this.element = content; this.content = content.textContent; }
      setMap(map) { if (map) host.querySelector('[data-map-canvas]').append(this.element); else this.element.remove(); }
      setZIndex() {}
    }
    window.kakao = {maps:{
      Map:MapDouble, LatLng, LatLngBounds:class { extend() {} }, CustomOverlay:Overlay,
      Polyline:class { constructor() { recorded.routes++; } setMap() {} },
      event:{
        addListener:(_,name,callback)=>listeners.set(name,callback),
        removeListener:(_,name)=>listeners.delete(name),
      },
    }};
    const map = mountMap(host,{
      kakaoMapKey:'sdk-double',onPick:point=>recorded.picks.push(point),onSelect:index=>recorded.selects.push(index),
    });
    await Promise.resolve();
    map.update({stops,route,selected:0});
    map.update({stops,route,selected:1});
    listeners.get('click')({latLng:new LatLng(37.55,127.123)});
    recorded.kakao = {
      canvasVisible: !host.querySelector('[data-map-canvas]').hidden,
      secondPressed: host.querySelectorAll('.sail-map-marker')[1].getAttribute('aria-pressed'),
      markerPhoto: !!host.querySelector('.sail-map-marker img'),
    };
    map.dispose();
    recorded.cleaned = host.childElementCount === 0 && listeners.size === 0;
    window.phase7MapChecks = recorded;
  })()`);
  await wait(() => evaluate('Boolean(window.phase7MapChecks)'), 'map checks');
  const result = await evaluate('window.phase7MapChecks');
  assert.ok(Math.abs(result.picks[0].latitude-37.5665)<.002);
  assert.ok(Math.abs(result.picks[0].longitude-126.978)<.002);
  assert.deepEqual(result.picks[1],{latitude:37.55,longitude:127.123});
  assert.deepEqual(result.selects,[1]);
  assert.deepEqual(result.searches,[0]);
  assert.equal(result.maps,1);
  assert.equal(result.markers,2);
  assert.equal(result.routes,1);
  assert.equal(result.fallback.selected,'true');
  assert.equal(result.focus,'1');
  assert.match(result.fallback.summary,/OSRM 도보 경로/);
  assert.deepEqual(result.kakao,{canvasVisible:true,secondPressed:'true',markerPhoto:true});
  assert.equal(result.cleaned,true);

  const [admin, user] = [...fixtures.keys()];
  const route = await fetch(origin+'/api/daylog/route',{
    method:'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},
    body:JSON.stringify({ stops:[], mode:'car' }),
  });
  assert.equal(route.status,200);
  assert.deepEqual(await route.json(),{route:null,reason:'unsupported-mode'});
  const usage = token => fetch(origin+'/api/daylog/map/usage',{headers:{Authorization:'Bearer '+token}});
  assert.equal((await usage(user)).status,403);
  const adminUsage = await usage(admin);
  assert.equal(adminUsage.status,200);
  assert.equal((await adminUsage.json()).scope,'instance');
  assert.deepEqual(checks.errors,[]);
  console.log('PASS Phase 7 map Chrome checks: coordinate fallback, marker and keyboard interaction, stable SDK adapter, cleanup, admin usage');
});
