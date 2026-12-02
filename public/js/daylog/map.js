const osm = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap 기여자</a>';
// Outbound links open the place in Kakao Map (no API key or quota needed). Coordinates are DAYLOG's own data.
const label = name => encodeURIComponent(String(name || '목적지').replace(/,/g, ' ').slice(0, 60));
export function mapLink(latitude, longitude, name = '목적지') {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  return `https://map.kakao.com/link/map/${label(name)},${latitude},${longitude}`;
}
export function directionsLink(stop) {
  if (Number.isFinite(stop?.latitude) && Number.isFinite(stop?.longitude)) return `https://map.kakao.com/link/to/${label(stop.name)},${stop.latitude},${stop.longitude}`;
  const query = [stop?.name, stop?.address].filter(Boolean).join(' ');
  return query ? `https://map.kakao.com/link/search/${encodeURIComponent(query.slice(0, 120))}` : '';
}
const isLocated = stop => Number.isFinite(stop?.latitude) && Math.abs(stop.latitude) <= 90
  && Number.isFinite(stop?.longitude) && Math.abs(stop.longitude) <= 180;

const width = 400, height = 210, tileSize = 256;
const seoul = { latitude: 37.5665, longitude: 126.978 };
const toPoint = ({ latitude, longitude }) => [longitude, latitude];
const xml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
function routeGeometry(route) {
  return Array.isArray(route?.points) && route.points.length > 1
    && route.points.every(point => Array.isArray(point) && isLocated({ longitude: point[0], latitude: point[1] })) ? route.points : null;
}
function projectMap(positions, template, zoomOffset = 0, center = null) {
  const mercator = ([lon, lat]) => {
    const angle = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
    return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2];
  };
  const projected = positions.map(mercator);
  const xs = projected.map(point => point[0]), ys = projected.map(point => point[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const fit = Math.min(305 / Math.max(maxX - minX, 1e-12), 130 / Math.max(maxY - minY, 1e-12));
  const zoom = Math.max(0, Math.min(19, Math.min(17, Math.floor(Math.log2(fit / tileSize))) + zoomOffset));
  const world = template ? tileSize * 2 ** zoom : Math.max(tileSize, Math.min(fit * 2 ** zoomOffset, tileSize * 2 ** 19));
  const [centerX, centerY] = center ? mercator(toPoint(center)) : [(minX + maxX) / 2, (minY + maxY) / 2];
  const left = centerX * world - width / 2, top = centerY * world - height / 2;
  const project = point => {
    const [x, y] = mercator(point);
    return [(x * world - left).toFixed(1), (y * world - top).toFixed(1)];
  };
  const tiles = [];
  if (template) {
    const count = 2 ** zoom;
    for (let row = Math.max(0, Math.floor(top / tileSize)); row <= Math.min(count - 1, Math.floor((top + height) / tileSize)); row++) {
      for (let col = Math.floor(left / tileSize); col <= Math.floor((left + width) / tileSize); col++) {
        const url = template.replaceAll('{z}', zoom).replaceAll('{x}', ((col % count) + count) % count).replaceAll('{y}', row);
        tiles.push(`<image x="${col * tileSize - left}" y="${row * tileSize - top}" width="256" height="256" href="${xml(url)}"/>`);
      }
    }
  }
  return {
    project, tiles: tiles.join(''),
    unproject: (x, y) => ({
      longitude: Math.round(((((x + left) / world) % 1 + 1) % 1 * 360 - 180) * 1e6) / 1e6,
      latitude: Math.round(Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + top) / world))) * 180 / Math.PI * 1e6) / 1e6,
    }),
  };
}

function photoUrl(stop, fallback) {
  const candidate = stop.image || stop.images?.[0] || fallback;
  if (typeof candidate !== 'string' || !/^(\/(?!\/)|https?:\/\/|blob:)/.test(candidate)) return '';
  try {
    const url = new URL(candidate, window.location.origin);
    if (url.protocol === 'https:' || (url.origin === window.location.origin && ['blob:', 'http:'].includes(url.protocol))) return url.href;
  } catch {
    // renderMap can also render as server markup.
    if (/^\/(?!\/)[\w/.-]+$/.test(candidate)) return candidate;
  }
  return '';
}
function describeRoute(stops, route, hasRoute) {
  const geo = stops.length > 0 && stops.every(isLocated);
  if (!stops.length) return '목적지를 추가하면 방문 순서가 표시됩니다.';
  if (hasRoute) return 'OSRM 도보 경로 · 예상 이동 시간 ' + Number(route.travelMinutes) + '분';
  if (!geo) return '방문 순서 예시 · 일부 위치 미확인';
  return '좌표 기반 직선 연결 · 실제 이동 경로 미확인';
}
function prepareMap({ stops, route, tiles, searchResults = [], zoom = 0, center = null, location = null, coordinateView = false }) {
  const geo = stops.length > 0 && stops.every(isLocated);
  const routePoints = geo ? routeGeometry(route) : null;
  let points = stops.map((_, index) => {
    const row = Math.floor(index / 4), col = index % 4;
    return [65 + (row % 2 ? 3 - col : col) * 88, 55 + row * 53 + (col % 2) * 15];
  });
  const searchPoints = searchResults.flatMap((result, index) => isLocated(result) ? [{ index, point: toPoint(result) }] : []);
  const locatedStops = stops.filter(isLocated).map(toPoint);
  const positions = [...locatedStops, ...(routePoints || []), ...searchPoints.map(item => item.point)];
  if (location) positions.push(toPoint(location));
  const starting = positions.length === 0 && coordinateView;
  if (starting) positions.push(toPoint(seoul));
  const frame = (positions.length && (geo || coordinateView)) ? projectMap(positions, tiles, starting ? zoom - 4 : zoom, center) : null;
  let line = points;
  if (frame) {
    points = stops.map(stop => isLocated(stop) ? frame.project(toPoint(stop)) : null);
    line = (routePoints ? routePoints.map(frame.project) : points.filter(Boolean));
  }
  const summary = describeRoute(stops, route, !!routePoints);
  const description = coordinateView && !tiles ? summary + ' · 배경 지도 없이 좌표 도식으로 표시' : summary;
  return { geo, routePoints, frame, points, line, searchPoints, description };
}
const svgAction = (attribute, value, name, selected) =>
  ` ${attribute}="${value}" tabindex="0" role="button" aria-label="${xml(name)}" aria-pressed="${selected}" style="cursor:pointer"`;
function mapMarkup(options, scene) {
  const { stops, selected, location, interactive = false, onSearchSelect = false } = options;
  const { geo, routePoints, frame, points, line, searchPoints, description } = scene;
  const [firstX, firstY] = points.find(Boolean) || [65, 106];
  const locationPoint = location && frame?.project(toPoint(location));
  return `<figure class="map-preview"><svg viewBox="0 0 400 210" role="${interactive || onSearchSelect ? 'group' : 'img'}" aria-label="${stops.length}개 목적지 방문 순서">
    <rect width="400" height="210" fill="var(--mist)"/>
    ${geo ? '<path d="M0 42h400M0 84h400M0 126h400M0 168h400M50 0v210M100 0v210M150 0v210M200 0v210M250 0v210M300 0v210M350 0v210" fill="none" stroke="var(--white)" stroke-width="1.5"/>' :
      '<path d="M-15 178 Q90 78 171 125T415 50" fill="none" stroke="var(--sky)" stroke-opacity=".55" stroke-width="36"/><path d="M6 54h111l34-42M25 116l62-34 99 6 73-67M198 200l58-61 96-10 45-36M273 208l45-46 82-13M60 210l56-29h109" fill="none" stroke="var(--white)" stroke-width="7"/>'}
    ${frame?.tiles || ''}
    <polyline points="${line.map(point => point.join(',')).join(' ')}" fill="none" stroke="var(--ocean)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" ${routePoints ? '' : 'stroke-dasharray="3 6"'}/>
    <image x="${Math.max(3, Number(firstX) - 36)}" y="${Math.max(3, Number(firstY) - 31)}" width="31" height="31" href="/assets/daylog/sailboat.svg"/>
    <image x="357" y="10" width="32" height="32" href="/assets/daylog/compass.svg"/>
    ${locationPoint ? `<circle cx="${locationPoint[0]}" cy="${locationPoint[1]}" r="7" fill="#1479bd" stroke="white" stroke-width="3"><title>현재 위치</title></circle>` : ''}
    ${searchPoints.map(({ index, point }) => {
      if (!frame) return '';
      const [x, y] = frame.project(point);
      return `<g${onSearchSelect ? svgAction('data-map-search',index,'검색 결과 ' + options.searchResults[index].name,false) : ''}><rect x="${Number(x)-8}" y="${Number(y)-8}" width="16" height="16" rx="4" fill="#328A9A" stroke="white"/><text x="${x}" y="${Number(y)+3}" text-anchor="middle" font-size="9" fill="white">${index+1}</text></g>`;
    }).join('')}
    ${points.map((point, index) => {
      if (!point) return '';
      const [x, y] = point;
      const stop = stops[index];
      const active = (interactive ? index : stop.position) === selected;
      const image = photoUrl(stop);
      return `<g${interactive ? svgAction('data-map-stop', index, `${index+1}. ${stop.name || '목적지'}`, active) : ''}>${image && active ? `<image href="${xml(image)}" x="${Number(x)-15}" y="${Number(y)-40}" width="30" height="25" preserveAspectRatio="xMidYMid slice"/>` : ''}<circle cx="${x}" cy="${y}" r="12" fill="${stop.status === 'visited' ? 'var(--ocean)' : stop.status === 'skipped' ? '#63788A' : 'var(--deep)'}" stroke="${active ? 'var(--gold)' : 'white'}" stroke-width="2"/><text x="${x}" y="${Number(y) + 4}" text-anchor="middle" fill="white" font-size="11" font-weight="800">${stop.status === 'skipped' ? '–' : index + 1}</text></g>`;
    }).join('')}
    </svg><figcaption>${description}${frame?.tiles || routePoints || stops.some(stop => stop.sourceRef?.startsWith('osm:')) ? ' · ' + osm : ''}</figcaption></figure>`;
}

export function renderMap(options) {
  return mapMarkup(options, prepareMap(options));
}

const kakaoLoads = new Map();
function loadKakao(key) {
  if (window.kakao?.maps?.Map) return Promise.resolve(window.kakao.maps);
  if (kakaoLoads.has(key)) return kakaoLoads.get(key);
  const request = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => reject(new Error('Kakao map timeout')), 6500);
    const failed = () => { clearTimeout(timeout); reject(new Error('Kakao map unavailable')); };
    script.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(key) + '&autoload=false';
    script.async = true;
    script.onerror = failed;
    script.onload = () => {
      const maps = window.kakao?.maps;
      if (!maps?.load) return failed();
      maps.load(() => {
        clearTimeout(timeout);
        if (maps.Map) resolve(maps);
        else failed();
      });
    };
    document.head.append(script);
  });
  kakaoLoads.set(key, request);
  return request;
}

function kakaoAdapter(maps, canvas, { onPick, onSelect, onSearchSelect }) {
  const latLng = ({ latitude, longitude }) => new maps.LatLng(latitude, longitude);
  const map = new maps.Map(canvas, { center: latLng(seoul), level: 6 });
  let state = { stops: [], searchResults: [] };
  let markers = [], markerKey, routeKey, fitKey, line, locationMarker;
  const pick = event => {
    const latitude = Math.round(event.latLng.getLat() * 1e6) / 1e6;
    const longitude = Math.round(event.latLng.getLng() * 1e6) / 1e6;
    if (isLocated({ latitude, longitude })) onPick?.({ latitude, longitude });
  };
  if (onPick) maps.event.addListener(map, 'click', pick);

  function fit() {
    map.relayout();
    const locations = [...state.stops, ...state.searchResults].filter(isLocated);
    const route = routeGeometry(state.route) || [];
    const points = [...locations.map(latLng), ...route.map(([lng, lat]) => new maps.LatLng(lat, lng))];
    if (!points.length) {
      map.setCenter(latLng(seoul));
      map.setLevel(6);
    } else if (points.length === 1) {
      map.setCenter(points[0]);
      map.setLevel(4);
    } else {
      const bounds = new maps.LatLngBounds();
      for (const point of points) bounds.extend(point);
      map.setBounds(bounds, 60, 55, 42, 55);
    }
  }
  function stopMarker(stop, index, search) {
    if (!isLocated(stop)) return null;
    const action = search ? onSearchSelect : onSelect;
    const marker = document.createElement(action ? 'button' : 'div');
    if (action) {
      marker.type = 'button';
      marker.addEventListener('click', event => {
        event.stopPropagation();
        action(index);
        if (event.detail === 0 && marker.isConnected && document.activeElement === document.body) marker.focus({ preventScroll: true });
      });
    }
    marker.className = 'sail-map-marker';
    marker.setAttribute('aria-label', (search ? '검색 결과 ' : '') + (index + 1) + '. ' + (stop.name || '목적지'));
    Object.assign(marker.style, {
      minWidth: '30px', minHeight: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center',
      gap: '5px', border: '2px solid white', borderRadius: '100px', padding: '2px 6px',
      color: 'white', font: '700 13px system-ui', boxShadow: '0 1px 4px #183c4d55',
    });
    const image = !search && photoUrl(stop);
    if (image) {
      const thumbnail = document.createElement('img');
      thumbnail.src = image;
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      Object.assign(thumbnail.style, { width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover' });
      thumbnail.addEventListener('error', () => thumbnail.remove(), { once: true });
      marker.append(thumbnail);
    }
    marker.append(String(stop.status === 'visited' ? '✓' : index + 1));
    const overlay = new maps.CustomOverlay({
      position: latLng(stop), content: marker, clickable: Boolean(action), zIndex: search ? 2 : 3,
    });
    overlay.setMap(map);
    return { marker, overlay, index, search, status: stop.status };
  }
  function update(next) {
    state = next;
    const nextMarkerKey = JSON.stringify([state.stops, state.searchResults].map(group => group.map(stop =>
      [stop.latitude, stop.longitude, stop.name, stop.status, stop.image, stop.images?.[0]]
    )));
    if (nextMarkerKey !== markerKey) {
      markerKey = nextMarkerKey;
      for (const { overlay } of markers) overlay.setMap(null);
      markers = [
        ...state.stops.map((stop, index) => stopMarker(stop, index, false)),
        ...state.searchResults.map((stop, index) => stopMarker(stop, index, true)),
      ].filter(Boolean);
    }
    for (const { marker, overlay, search, index, status } of markers) {
      const active = !search && index === state.selected;
      marker.style.background = search ? '#287e87' : active ? '#125887' : status === 'visited' ? '#1b6e82' : '#183c55';
      marker.style.borderColor = active ? '#efca7a' : 'white';
      if (marker.tagName === 'BUTTON') marker.setAttribute('aria-pressed', String(active));
      overlay.setZIndex(active ? 4 : search ? 2 : 3);
    }
    const routed = routeGeometry(state.route);
    const path = routed || (state.stops.every(isLocated) ? state.stops.map(toPoint) : []);
    const nextRouteKey = JSON.stringify([Boolean(routed), path]);
    if (routeKey !== nextRouteKey) {
      routeKey = nextRouteKey;
      line?.setMap(null);
      line = path.length > 1 ? new maps.Polyline({
        map, path: path.map(([longitude,latitude]) => latLng({ latitude, longitude })), strokeWeight: 4,
        strokeColor: '#176ca5', strokeOpacity: .9, strokeStyle: routed ? 'solid' : 'shortdash',
      }) : null;
    }
    const nextFitKey = JSON.stringify([state.stops.filter(isLocated).map(toPoint),
      state.searchResults.filter(isLocated).map(toPoint), routed]);
    if (nextFitKey !== fitKey) { fitKey = nextFitKey; fit(); }
  }
  const resize = globalThis.ResizeObserver && new ResizeObserver(() => map.relayout());
  resize?.observe(canvas);
  return {
    fit, update,
    zoom: step => map.setLevel(Math.max(1, Math.min(14, map.getLevel() - step)), { animate: true }),
    locate(position) {
      locationMarker?.setMap(null);
      locationMarker = new maps.Circle({
        map, center: latLng(position), radius: 22, strokeWeight: 2, strokeColor: '#fff',
        fillColor: '#176ca5', fillOpacity: .9, zIndex: 5,
      });
      map.panTo(latLng(position));
    },
    dispose() {
      resize?.disconnect();
      if (onPick) maps.event.removeListener(map, 'click', pick);
      for (const { overlay } of markers) overlay.setMap(null);
      line?.setMap(null);
      locationMarker?.setMap(null);
    },
  };
}

export function mountMap(host, { kakaoMapKey, tiles, onPick, onSelect, onSearchSelect } = {}) {
  const events = new AbortController();
  const signal = events.signal;
  host.innerHTML = `<div class="editor-actions sail-map-controls" aria-label="지도 도구">
    <button type="button" class="button secondary" data-map-control="in" aria-label="지도 확대">＋</button>
    <button type="button" class="button secondary" data-map-control="out" aria-label="지도 축소">−</button>
    <button type="button" class="button secondary" data-map-control="fit">전체 경로</button>
    <button type="button" class="button secondary" data-map-control="here">현재 위치</button>
  </div><p class="voyage-hint" role="status" data-map-message></p>
  <div data-map-canvas></div><div data-map-fallback></div><p class="voyage-hint" data-map-caption hidden></p>`;
  const canvas = host.querySelector('[data-map-canvas]');
  const fallback = host.querySelector('[data-map-fallback]');
  const message = host.querySelector('[data-map-message]');
  const caption = host.querySelector('[data-map-caption]');
  canvas.hidden = true;
  let adapter, scene, viewKey, location = null, center = null, zoom = 0;
  let state = { stops: [], route: null, searchResults: [], selected: null };
  function draw() {
    if (adapter) {
      adapter.update(state);
      caption.textContent = describeRoute(state.stops,state.route,!!routeGeometry(state.route));
      return;
    }
    const options = { ...state, tiles, zoom, center, location, coordinateView: true,
      interactive: Boolean(onSelect), onSearchSelect };
    scene = prepareMap(options);
    const focused = fallback.contains(document.activeElement) ? document.activeElement.dataset : null;
    fallback.innerHTML = mapMarkup(options,scene);
    if (focused) focusMarker(focused);
    const svg = fallback.querySelector('svg');
    if (onPick && scene.frame) {
      svg.style.cursor = 'crosshair';
      svg.setAttribute('aria-label', '지도에서 좌표 선택. 키보드는 위치 입력란을 이용하세요.');
    }
  }
  function fit() {
    center = null; zoom = 0;
    if (adapter) adapter.fit();
    else draw();
  }
  function update(next) {
    state = { ...state, ...next };
    const geometry = JSON.stringify([state.stops.map(stop => [stop.longitude,stop.latitude]),
      state.searchResults.filter(isLocated).map(toPoint)]);
    if (geometry !== viewKey) { viewKey = geometry; center = null; zoom = 0; }
    draw();
  }
  function focusMarker({ mapStop, mapSearch }) {
    if (mapStop !== undefined) fallback.querySelector(`[data-map-stop="${Number(mapStop)}"]`)?.focus({ preventScroll: true });
    else if (mapSearch !== undefined) fallback.querySelector(`[data-map-search="${Number(mapSearch)}"]`)?.focus({ preventScroll: true });
  }
  function handleSelection(event) {
    const marker = event.target.closest('[data-map-stop], [data-map-search]');
    if (!marker) return false;
    if ('mapStop' in marker.dataset) onSelect?.(Number(marker.dataset.mapStop));
    else onSearchSelect?.(Number(marker.dataset.mapSearch));
    if (event.type === 'keydown' && document.activeElement === document.body) focusMarker(marker.dataset);
    return true;
  }
  fallback.addEventListener('click', event => {
    if (handleSelection(event) || !onPick || !scene?.frame) return;
    const svg = event.target.closest('svg');
    const transform = svg?.getScreenCTM();
    if (transform) {
      const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      onPick(scene.frame.unproject(point.x,point.y));
    }
  }, { signal });
  fallback.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && handleSelection(event)) event.preventDefault();
  }, { signal });
  host.querySelector('.sail-map-controls').addEventListener('click', event => {
    const action = event.target.closest('[data-map-control]')?.dataset.mapControl;
    if (action === 'fit') fit();
    if (action === 'in' || action === 'out') {
      const delta = action === 'in' ? 1 : -1;
      if (adapter) adapter.zoom(delta);
      else if (scene?.frame) { zoom = Math.max(-4,Math.min(4,zoom+delta)); draw(); }
    }
    if (action === 'here') {
      if (!globalThis.navigator?.geolocation) { message.textContent = '이 브라우저에서는 현재 위치를 표시할 수 없어요.'; return; }
      message.textContent = '현재 위치를 찾는 중이에요.';
      navigator.geolocation.getCurrentPosition(({coords}) => {
        if (signal.aborted) return;
        location = { latitude: coords.latitude, longitude: coords.longitude };
        if (!isLocated(location)) return;
        center = location;
        if (adapter) adapter.locate(location);
        else draw();
        message.textContent = '현재 위치를 지도에 표시했어요.';
      }, () => {
        if (!signal.aborted) message.textContent = '현재 위치를 사용할 수 없어요. 지도와 코스 편집은 계속 사용할 수 있어요.';
      }, { timeout: 8000, maximumAge: 30000 });
    }
  }, { signal });
  update({});
  if (kakaoMapKey) {
    loadKakao(kakaoMapKey).then(maps => {
      if (signal.aborted) return;
      canvas.hidden = false;
      canvas.style.minHeight = 'clamp(250px, 42vh, 510px)';
      adapter = kakaoAdapter(maps, canvas, { onPick, onSelect, onSearchSelect });
      fallback.hidden = true;
      caption.hidden = false;
      draw();
      if (location) adapter.locate(location);
    }).catch(() => {
      if (signal.aborted) return;
      adapter?.dispose();
      adapter = null;
      canvas.hidden = true;
      fallback.hidden = false;
      caption.hidden = true;
      message.textContent = '지도를 불러오지 못했어요. 목적지와 항로를 미리보기로 표시해요.';
      draw();
    });
  }
  return {
    update, fit,
    dispose() {
      events.abort();
      adapter?.dispose();
      host.replaceChildren();
    },
  };
}
