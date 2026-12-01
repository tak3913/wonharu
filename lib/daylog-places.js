const demo = [
  { name: '샘플 · 벽돌집 커피', kind: '카페', address: '서울 성동구 (예시)', latitude: 37.544, longitude: 127.056 },
  { name: '샘플 · 블루룸 갤러리', kind: '전시', address: '서울 성동구 (예시)', latitude: 37.548, longitude: 127.050 },
];

export const hasCoordinates = ({ latitude, longitude }) => Number.isFinite(latitude) && Math.abs(latitude) <= 90
  && Number.isFinite(longitude) && Math.abs(longitude) <= 180;

export async function searchPlaces(query) {
  const endpoint = process.env.DAYLOG_NOMINATIM_URL;
  if (!endpoint) return { source: 'mock', places: process.env.NODE_ENV === 'production' ? [] : demo.filter(
    place => (place.name + place.kind + place.address).includes(query)).map(place => ({ ...place, sourceRef: 'mock' })) };
  const url = new URL(endpoint);
  if (url.hostname === 'nominatim.openstreetmap.org') throw new Error('Configure a dedicated geocoder.');
  url.search = new URLSearchParams({
    q: query, format: 'jsonv2', limit: '8', countrycodes: 'kr', bounded: '1',
    viewbox: '126.76,37.71,127.19,37.41', 'accept-language': 'ko',
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Place provider unavailable');
  const list = await response.json();
  return { source: 'osm', places: list.map(row => ({
    name: String(row.name || row.display_name).slice(0, 160), kind: String(row.type || '장소').slice(0, 60),
    address: String(row.display_name || '').slice(0, 250), latitude: Number(row.lat), longitude: Number(row.lon),
    sourceRef: 'osm:' + row.osm_type + ':' + row.osm_id,
  })).filter(hasCoordinates) };
}

export async function lookupRoute(stops) {
  const endpoint = process.env.DAYLOG_OSRM_URL;
  if (!endpoint || stops.length < 2 || stops.length > 12 || !stops.every(stop => stop && hasCoordinates(stop))) return null;
  const points = stops.map(({ latitude, longitude }) => longitude + ',' + latitude).join(';');
  try {
    const url = new URL(`route/v1/foot/${points}?geometries=geojson&overview=simplified&steps=false`, endpoint.replace(/\/?$/, '/'));
    const response = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) return null;
    const { routes } = await response.json();
    const first = routes?.[0], coordinates = first?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 2000
      || !coordinates.every(([longitude, latitude]) => hasCoordinates({ latitude, longitude }))
      || !Number.isFinite(first.duration) || first.duration < 0 || !Number.isFinite(first.distance) || first.distance < 0) return null;
    return { points: coordinates, travelMinutes: Math.ceil(first.duration / 60), distanceMeters: Math.round(first.distance) };
  } catch { return null; }
}
