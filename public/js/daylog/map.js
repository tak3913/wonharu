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
const isLocated = stop => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude);

const width = 400, height = 210, tileSize = 256;
const xml = value => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
function projectMap(positions, template) {
  const mercator = ([lon, lat]) => {
    const angle = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
    return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2];
  };
  const projected = positions.map(mercator);
  const xs = projected.map(point => point[0]), ys = projected.map(point => point[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const fit = Math.min(305 / Math.max(maxX - minX, 1e-12), 130 / Math.max(maxY - minY, 1e-12));
  const zoom = Math.max(0, Math.min(17, Math.floor(Math.log2(fit / tileSize))));
  const world = template ? tileSize * 2 ** zoom : Math.min(fit, tileSize * 2 ** 17);
  const left = (minX + maxX) * world / 2 - width / 2, top = (minY + maxY) * world / 2 - height / 2;
  const project = point => {
    const [x, y] = mercator(point);
    return [(x * world - left).toFixed(1), (y * world - top).toFixed(1)];
  };
  const tiles = [];
  if (template) {
    const count = 2 ** zoom;
    for (let row = Math.max(0, Math.floor(top / tileSize)); row <= Math.min(count - 1, Math.floor((top + height) / tileSize)); row++) {
      for (let col = Math.floor(left / tileSize); col <= Math.floor((left + width) / tileSize); col++) {
        const url = template.replaceAll('{z}', zoom).replaceAll('{x}', (col + count) % count).replaceAll('{y}', row);
        tiles.push(`<image x="${col * tileSize - left}" y="${row * tileSize - top}" width="256" height="256" href="${xml(url)}"/>`);
      }
    }
  }
  return { project, tiles: tiles.join('') };
}

export function renderMap({ stops, route, tiles: template, selected }) {
  const geo = stops.length > 0 && stops.every(isLocated);
  const routePoints = geo ? route?.points : null;
  let points = stops.map((_, index) => {
    const row = Math.floor(index / 4), col = index % 4;
    return [65 + (row % 2 ? 3 - col : col) * 88, 55 + row * 53 + (col % 2) * 15];
  });
  let line = points, tiles = '';
  if (geo) {
    const positions = stops.map(stop => [stop.longitude, stop.latitude]);
    const frame = projectMap([...positions, ...(routePoints || [])], template);
    const { project } = frame;
    tiles = frame.tiles;
    points = positions.map(project);
    line = routePoints ? routePoints.map(project) : points;
  }
  const [firstX, firstY] = points[0] || [65, 106];
  const description = !stops.length ? '목적지를 추가하면 방문 순서가 표시됩니다.'
    : routePoints ? 'OSRM 도보 경로 · 예상 이동 시간 ' + route.travelMinutes + '분'
    : geo ? '좌표 기반 직선 연결 · 실제 도보 경로 미확인' : '방문 순서 예시 · 일부 위치 미확인';
  return `<figure class="map-preview"><svg viewBox="0 0 400 210" role="img" aria-label="${stops.length}개 목적지 방문 순서">
    <rect width="400" height="210" fill="var(--mist)"/>
    ${geo ? '<path d="M0 42h400M0 84h400M0 126h400M0 168h400M50 0v210M100 0v210M150 0v210M200 0v210M250 0v210M300 0v210M350 0v210" fill="none" stroke="var(--white)" stroke-width="1.5"/>' :
      '<path d="M-15 178 Q90 78 171 125T415 50" fill="none" stroke="var(--sky)" stroke-opacity=".55" stroke-width="36"/><path d="M6 54h111l34-42M25 116l62-34 99 6 73-67M198 200l58-61 96-10 45-36M273 208l45-46 82-13M60 210l56-29h109" fill="none" stroke="var(--white)" stroke-width="7"/>'}
    ${tiles}
    <polyline points="${line.map(point => point.join(',')).join(' ')}" fill="none" stroke="var(--ocean)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" ${routePoints ? '' : 'stroke-dasharray="3 6"'}/>
    <image x="${Math.max(3, Number(firstX) - 36)}" y="${Math.max(3, Number(firstY) - 31)}" width="31" height="31" href="/assets/daylog/sailboat.svg"/>
    <image x="357" y="10" width="32" height="32" href="/assets/daylog/compass.svg"/>
    ${points.map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="12" fill="${stops[index].status === 'visited' ? 'var(--ocean)' : stops[index].status === 'skipped' ? '#63788A' : 'var(--deep)'}" stroke="${stops[index].position !== undefined && stops[index].position === selected ? 'var(--gold)' : 'white'}" stroke-width="2"/><text x="${x}" y="${Number(y) + 4}" text-anchor="middle" fill="white" font-size="11" font-weight="800">${stops[index].status === 'skipped' ? '–' : index + 1}</text>`).join('')}
    </svg><figcaption>${description}${tiles || routePoints || stops.some(stop => stop.sourceRef?.startsWith('osm:')) ? ' · ' + osm : ''}</figcaption></figure>`;
}
