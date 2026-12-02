// Place providers for DAYLOG.
// - Stored course data must come from sources that permit storage: DAYLOG spots (public data,
//   operator entries) and the government geocoder (VWorld). Kakao Local API results may not be
//   stored under Kakao's policy, so Kakao is used only for the map display SDK and outbound links.
// - The optional OSRM endpoint must use a foot profile. Kakao's map SDK does not calculate routes.
const demo = [
  { name: '샘플 · 벽돌집 커피', kind: '카페', address: '서울 성동구 (예시)', latitude: 37.544, longitude: 127.056 },
  { name: '샘플 · 블루룸 갤러리', kind: '전시', address: '서울 성동구 (예시)', latitude: 37.548, longitude: 127.050 },
];

export const hasCoordinates = ({ latitude, longitude }) => Number.isFinite(latitude) && Math.abs(latitude) <= 90
  && Number.isFinite(longitude) && Math.abs(longitude) <= 180;

const clean = (value, max) => String(value ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

async function nominatim(query, endpoint) {
  const url = new URL(endpoint);
  if (url.hostname === 'nominatim.openstreetmap.org') throw new Error('Configure a dedicated geocoder.');
  url.search = new URLSearchParams({
    q: query, format: 'jsonv2', limit: '8', countrycodes: 'kr', bounded: '1',
    viewbox: '126.76,37.71,127.19,37.41', 'accept-language': 'ko',
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Place provider unavailable');
  const list = await response.json();
  return list.map(row => ({
    name: clean(row.name || row.display_name, 160), kind: clean(row.type || '장소', 60),
    address: clean(row.display_name, 250), latitude: Number(row.lat), longitude: Number(row.lon),
    sourceRef: 'osm:' + row.osm_type + ':' + row.osm_id,
  })).filter(hasCoordinates);
}

// searchPlaces(query, { catalog }) — catalog is an async function returning stored DAYLOG spots.
export async function searchPlaces(query, { catalog } = {}) {
  const places = [];
  let source = 'catalog';
  if (catalog) {
    for (const row of await catalog(query)) places.push({
      name: clean(row.name, 160), kind: clean(row.kind, 60), address: clean(row.address, 250),
      latitude: row.latitude == null ? null : Number(row.latitude), longitude: row.longitude == null ? null : Number(row.longitude),
      sourceRef: clean(row.sourceRef, 120), verifiedOn: row.verifiedOn || null,
    });
  }
  const endpoint = process.env.DAYLOG_NOMINATIM_URL;
  if (endpoint && places.length < 8) {
    try {
      const results = await nominatim(query, endpoint);
      const identifiers = new Set(places.map(place => place.sourceRef).filter(Boolean));
      places.push(...results.filter(place => !identifiers.has(place.sourceRef)).slice(0, 8 - places.length));
      source = places.some(place => place.sourceRef?.startsWith('osm:')) ? 'catalog+osm' : source;
    } catch {
      return { source, places, providerUnavailable: true };
    }
  }
  if (!catalog && !endpoint) return { source: 'mock', places: process.env.NODE_ENV === 'production' ? [] : demo.filter(
    place => (place.name + place.kind + place.address).includes(query)).map(place => ({ ...place, sourceRef: 'mock' })) };
  return { source, places };
}

// Government geocoder (VWorld, 국토교통부). Its licence places no restriction on storing results.
export async function geocodeAddress(address) {
  const key = process.env.DAYLOG_VWORLD_KEY;
  const query = clean(address, 200);
  if (!key || !query) return { source: 'none', result: null };
  for (const type of ['road', 'parcel']) {
    const url = new URL('https://api.vworld.kr/req/address');
    url.search = new URLSearchParams({ service: 'address', request: 'getcoord', version: '2.0', crs: 'epsg:4326',
      address: query, refine: 'true', simple: 'false', format: 'json', type, key });
    if (process.env.DAYLOG_VWORLD_DOMAIN) url.searchParams.set('domain', process.env.DAYLOG_VWORLD_DOMAIN);
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Geocoder unavailable');
    const body = await response.json();
    const status = body?.response?.status;
    if (status === 'NOT_FOUND') continue;
    if (status !== 'OK') throw new Error('Geocoder unavailable');
    const point = body.response.result?.point;
    const latitude = Number(point?.y), longitude = Number(point?.x);
    if (!hasCoordinates({ latitude, longitude })) continue;
    return { source: 'vworld', result: {
      address: clean(body.response.refined?.text || query, 250), latitude: Math.round(latitude * 1e6) / 1e6,
      longitude: Math.round(longitude * 1e6) / 1e6, kind: type,
    } };
  }
  return { source: 'vworld', result: null };
}

const routeCache = new Map();
const routeInFlight = new Map();
const routeCacheAge = 5 * 60_000;
const routeCacheSize = 128;
export const routeModes = Object.freeze(['walk', 'car', 'transit']);
const usage = { requests: 0, cacheHits: 0, shared: 0, succeeded: 0, failed: 0, throttled: 0 };
export const routeUsage = () => ({ ...usage, cached: routeCache.size, inFlight: routeInFlight.size });
let routeWindow = { minute: 0, count: 0 };

async function fetchWalkingRoute(endpoint, points) {
  try {
    const url = new URL(`route/v1/foot/${points}?geometries=geojson&overview=simplified&steps=false`, endpoint.replace(/\/?$/, '/'));
    const response = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) return null;
    const { routes } = await response.json();
    const first = routes?.[0], coordinates = first?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 2000
      || !coordinates.every(point => Array.isArray(point) && hasCoordinates({ latitude: point[1], longitude: point[0] }))
      || !Number.isFinite(first.duration) || first.duration < 0 || !Number.isFinite(first.distance) || first.distance < 0) return null;
    const legs = Array.isArray(first.legs) && first.legs.every(leg =>
      Number.isFinite(leg?.duration) && leg.duration >= 0 && Number.isFinite(leg.distance) && leg.distance >= 0)
      ? first.legs.map(leg => ({ travelMinutes: Math.ceil(leg.duration / 60), distanceMeters: Math.round(leg.distance) })) : [];
    return { provider: 'osrm', mode: 'walk', points: coordinates,
      travelMinutes: Math.ceil(first.duration / 60), distanceMeters: Math.round(first.distance), legs };
  } catch { return null; }
}

export async function lookupRoute(stops, { mode = 'walk' } = {}) {
  const endpoint = process.env.DAYLOG_OSRM_URL;
  if (!endpoint || mode !== 'walk' || !Array.isArray(stops) || stops.length < 2 || stops.length > 12
    || !stops.every(stop => stop && hasCoordinates(stop))) return null;
  const points = stops.map(({ latitude, longitude }) =>
    Math.round(longitude * 1e6) / 1e6 + ',' + Math.round(latitude * 1e6) / 1e6
  ).join(';');
  const key = endpoint + '|' + points;
  const cached = routeCache.get(key);
  if (cached?.expires > Date.now()) { usage.cacheHits++; return cached.route; }
  routeCache.delete(key);
  if (routeInFlight.has(key)) { usage.shared++; return routeInFlight.get(key); }
  const minute = Math.floor(Date.now() / 60_000);
  if (routeWindow.minute !== minute) routeWindow = { minute, count: 0 };
  if (routeInFlight.size >= 8 || routeWindow.count >= 120) { usage.throttled++; return null; }
  routeWindow.count++;
  usage.requests++;
  const pending = fetchWalkingRoute(endpoint, points).then(route => {
    if (!route) { usage.failed++; return route; }
    usage.succeeded++;
    if (routeCache.size === routeCacheSize) routeCache.delete(routeCache.keys().next().value);
    routeCache.set(key, { expires: Date.now() + routeCacheAge, route });
    return route;
  }).finally(() => routeInFlight.delete(key));
  routeInFlight.set(key, pending);
  return pending;
}
