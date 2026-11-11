import { XMLParser, XMLValidator } from 'fast-xml-parser';

const BASE = 'https://www.kopis.or.kr/openApi/restful';
const parser = new XMLParser({ ignoreAttributes: false, trimValues: true, parseTagValue: false });
const asArray = value => value == null ? [] : Array.isArray(value) ? value : [value];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export class SourceError extends Error {
  constructor(kind, status = null) { super(kind); this.name = 'SourceError'; this.kind = kind; this.status = status; }
}

function xmlRows(xml) {
  if (XMLValidator.validate(xml) !== true) throw new SourceError('invalid_xml');
  const result = parser.parse(xml);
  if (result.error || result.ERROR || result.response?.error) throw new SourceError('api_error');
  if (!Object.hasOwn(result, 'dbs')) throw new SourceError('unexpected_response');
  return asArray(result.dbs?.db);
}

export function splitDateRange(start, end) {
  const date = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('날짜는 YYYY-MM-DD 형식이어야 합니다.');
    const result = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(result.getTime()) || result.toISOString().slice(0, 10) !== value) throw new Error('유효하지 않은 날짜입니다.');
    return result;
  };
  let current = date(start);
  const last = date(end);
  if (current > last) throw new Error('종료일은 시작일 이후여야 합니다.');
  const windows = [];
  while (current <= last) {
    const finish = new Date(Math.min(last.getTime(), current.getTime() + 30 * 86400000));
    windows.push([current.toISOString().slice(0, 10), finish.toISOString().slice(0, 10)]);
    current = new Date(finish.getTime() + 86400000);
  }
  return windows;
}

export function createKopisSource({ key, fetcher = fetch, retryDelay = 250, maxAttempts = 3 } = {}) {
  if (!key?.trim()) throw new Error('KOPIS_API_KEY가 필요합니다.');
  async function request(path, query = {}, retryBadRequest = false) {
    const url = new URL(`${BASE}/${path}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
    url.searchParams.set('service', key.trim());
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await fetcher(url, { signal: AbortSignal.timeout(12000) });
        if (response.ok) return xmlRows(await response.text());
        if (!([429, 500, 502, 503, 504].includes(response.status)
          || (retryBadRequest && response.status === 400)) || attempt === maxAttempts) {
          throw new SourceError('http_error', response.status);
        }
      } catch (error) {
        if (error instanceof SourceError) throw error;
        if (attempt === maxAttempts) throw new SourceError('network_error');
      }
      await wait(retryDelay * attempt);
    }
  }
  return {
    async list(start, end, page, rows = 100) {
      if (rows < 1 || rows > 100 || page < 1) throw new Error('KOPIS 페이지 범위를 벗어났습니다.');
      const days = (new Date(`${end}T00:00:00Z`) - new Date(`${start}T00:00:00Z`)) / 86400000;
      if (days < 0 || days > 30) throw new Error('KOPIS 요청 기간은 최대 31일입니다.');
      return request('pblprfr', { stdate: start.replaceAll('-', ''), eddate: end.replaceAll('-', ''), cpage: page, rows });
    },
    async performance(id) {
      if (!/^PF\d+$/.test(id)) throw new SourceError('invalid_id');
      return (await request(`pblprfr/${encodeURIComponent(id)}`, {}, true))[0] || null;
    },
    async venue(id) {
      if (!/^FC\d+$/.test(id)) throw new SourceError('invalid_id');
      return (await request(`prfplc/${encodeURIComponent(id)}`, {}, true))[0] || null;
    },
  };
}
