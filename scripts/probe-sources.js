// 읽기 전용 공급원 확인: npm run probe:sources
// TourAPI 축제, 문화포털 분야 코드, 서울시 문화행사 정보의 실제 응답 형식을 확인해
// .runtime/source-probe.json에 저장한다. 키 값은 저장 전에 모두 가린다. DB에는 아무것도 쓰지 않는다.
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';

const keys = { tour: process.env.TOUR_API_KEY?.trim(), culture: process.env.CULTURE_API_KEY?.trim(), seoul: process.env.SEOUL_OPEN_API_KEY?.trim() };
const secrets = Object.values(keys).filter(Boolean).flatMap(key => [key, encodeURIComponent(key)]);
const redact = text => secrets.reduce((value, secret) => value.split(secret).join('***'), String(text));
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const ymd = today.replaceAll('-', '');
const result = { checkedAt: new Date().toISOString(), keysPresent: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, Boolean(v)])), tour: [], culture: [], seoul: [] };

async function get(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const text = await response.text();
    return { status: response.status, contentType: response.headers.get('content-type'), body: redact(text).slice(0, 6000) };
  } catch (error) { return { error: redact(error.message) }; }
}

if (keys.tour) {
  for (const operation of ['searchFestival2', 'searchFestival']) {
    for (const region of ['11', '41', '28']) {
      const url = new URL(`https://apis.data.go.kr/B551011/KorService2/${operation}`);
      Object.entries({ serviceKey: keys.tour, MobileOS: 'ETC', MobileApp: 'duk-calendar', _type: 'json', numOfRows: '5', pageNo: '1',
        arrange: 'A', eventStartDate: ymd, lDongRegnCd: region }).forEach(([k, v]) => url.searchParams.set(k, v));
      result.tour.push({ operation, region, ...(await get(url)) });
    }
    if (result.tour.some(row => row.status === 200 && row.body.includes('"item"'))) break;
  }
}

if (keys.culture) {
  for (const realmCode of ['A000', 'B000', 'B002', 'C000', 'D000', 'E000', 'F000', 'G000', 'L000']) {
    const url = new URL('https://apis.data.go.kr/B553457/cultureinfo/realm2');
    Object.entries({ serviceKey: keys.culture, realmCode, from: ymd, to: ymd, serviceTp: 'A', PageNo: '1', numOfrows: '5' }).forEach(([k, v]) => url.searchParams.set(k, v));
    const row = await get(url);
    const names = [...(row.body || '').matchAll(/<realmName>([^<]*)<\/realmName>/g)].map(match => match[1]);
    const total = (row.body || '').match(/<totalCount>(\d+)<\/totalCount>/)?.[1] ?? null;
    result.culture.push({ realmCode, status: row.status, totalCount: total, realmNames: [...new Set(names)], sample: (row.body || row.error || '').slice(0, 1500) });
  }
}

if (keys.seoul) {
  for (const service of ['culturalEventInfo']) {
    const row = await get(`http://openapi.seoul.go.kr:8088/${encodeURIComponent(keys.seoul)}/json/${service}/1/5/`);
    result.seoul.push({ service, ...row });
  }
}

await mkdir(new URL('../.runtime/', import.meta.url), { recursive: true });
await writeFile(new URL('../.runtime/source-probe.json', import.meta.url), JSON.stringify(result, null, 2));
console.log('저장: .runtime/source-probe.json');
console.log(JSON.stringify({ keysPresent: result.keysPresent,
  tour: result.tour.map(row => `${row.operation} ${row.region}: ${row.status ?? row.error}`),
  culture: result.culture.map(row => `${row.realmCode}: ${row.status} total=${row.totalCount} ${row.realmNames.join('/')}`),
  seoul: result.seoul.map(row => `${row.service}: ${row.status ?? row.error}`) }, null, 2));
