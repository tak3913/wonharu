// 한국관광공사 국문 관광정보 서비스(KorService2) 행사 조회. 읽기 전용이며 키는 요청에만 쓰고 결과에 남기지 않는다.
const BASE = 'https://apis.data.go.kr/B551011/KorService2';
export const METRO_REGIONS = { '11': '서울', '41': '경기', '28': '인천' };
const asArray = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export class TourSourceError extends Error {
  constructor(kind, status = null) { super(kind); this.name = 'TourSourceError'; this.kind = kind; this.status = status; }
}

export function createTourSource({ key, fetcher = fetch, retryDelay = 300, maxAttempts = 3 } = {}) {
  if (!key?.trim()) throw new Error('TOUR_API_KEY가 필요합니다.');
  async function call(operation, params) {
    const url = new URL(`${BASE}/${operation}`);
    Object.entries({ serviceKey: key.trim(), MobileOS: 'ETC', MobileApp: 'duk-calendar', _type: 'json', ...params })
      .forEach(([name, value]) => url.searchParams.set(name, String(value)));
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetcher(url, { signal: AbortSignal.timeout(15000) });
        const text = await response.text();
        if (!response.ok) throw new TourSourceError('http_error', response.status);
        let json;
        try { json = JSON.parse(text); } catch { throw new TourSourceError(/SERVICE_KEY|SERVICE KEY/i.test(text) ? 'key_error' : 'invalid_json'); }
        const header = json?.response?.header;
        if (header?.resultCode !== '0000') throw new TourSourceError('api_error');
        const body = json.response.body || {};
        return { items: asArray(body.items?.item), totalCount: Number(body.totalCount) || 0 };
      } catch (error) {
        lastError = error instanceof TourSourceError ? error : new TourSourceError('network_error');
        if (['key_error', 'api_error'].includes(lastError.kind) || attempt === maxAttempts) break;
        await wait(retryDelay * attempt);
      }
    }
    throw lastError;
  }
  return {
    // eventStartDate 이후에 진행 중이거나 시작하는 행사(종료일이 지나지 않은 행사)를 돌려준다.
    listFestivals: ({ region, eventStartDate, pageNo = 1, numOfRows = 100 }) =>
      call('searchFestival2', { lDongRegnCd: region, eventStartDate, pageNo, numOfRows, arrange: 'A' }),
    detailCommon: async contentId => (await call('detailCommon2', { contentId })).items[0] || null,
    detailIntro: async (contentId, contentTypeId = 15) => (await call('detailIntro2', { contentId, contentTypeId })).items[0] || null,
  };
}
