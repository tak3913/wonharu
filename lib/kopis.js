import { XMLParser, XMLValidator } from 'fast-xml-parser';

const BASE_URL = 'https://www.kopis.or.kr/openApi/restful/pblprfr';
const parser = new XMLParser({ ignoreAttributes: false, trimValues: true, parseTagValue: false });
const asArray = value => value == null ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'string' ? value : '';

export class KopisError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function mapShow(row) {
  return {
    id: text(row.mt20id), source: 'kopis', kind: 'performance', title: text(row.prfnm), startDate: text(row.prfpdfrom),
    endDate: text(row.prfpdto), venue: text(row.fcltynm), area: text(row.area),
    genre: text(row.genrenm), status: text(row.prfstate), posterUrl: safeUrl(row.poster),
  };
}

function mapDetail(row) {
  return {
    ...mapShow(row), cast: text(row.prfcast), crew: text(row.prfcrew),
    runtime: text(row.prfruntime), age: text(row.prfage), price: text(row.pcseguidance),
    schedule: text(row.dtguidance), synopsis: text(row.sty),
    images: asArray(row.styurls?.styurl).map(safeUrl).filter(Boolean),
    ticketLinks: asArray(row.relates?.relate).map(link => ({
      name: text(link.relatenm), url: safeUrl(link.relateurl),
    })).filter(link => link.url),
  };
}

async function request(url, fetcher = fetch) {
  const key = process.env.KOPIS_API_KEY?.trim();
  if (!key) throw new KopisError('KOPIS_API_KEY가 설정되지 않았습니다. .env 파일을 확인해주세요.', 503);
  url.searchParams.set('service', key);
  let response;
  try { response = await fetcher(url, { signal: AbortSignal.timeout(12000) }); }
  catch { throw new KopisError('KOPIS 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'); }
  if (!response.ok) throw new KopisError(`KOPIS 요청이 실패했습니다. (${response.status})`);
  const xml = await response.text();
  if (XMLValidator.validate(xml) !== true) throw new KopisError('KOPIS 응답을 읽지 못했습니다.');
  const result = parser.parse(xml);
  const error = result.error || result.ERROR || result.response?.error;
  if (error) throw new KopisError('KOPIS 서비스 키 또는 요청 조건을 확인해주세요.');
  if (!Object.hasOwn(result, 'dbs')) throw new KopisError('KOPIS 응답 형식이 예상과 다릅니다.');
  return result.dbs && typeof result.dbs === 'object' ? result.dbs : {};
}

export async function listShows({ month, date, page = 1, rows = 30 }, fetcher) {
  const [year, mon] = (date || month).split('-').map(Number);
  const start = date ? date.replaceAll('-', '') : `${year}${String(mon).padStart(2, '0')}01`;
  const end = date ? start : `${year}${String(mon).padStart(2, '0')}${String(new Date(Date.UTC(year, mon, 0)).getUTCDate()).padStart(2, '0')}`;
  const url = new URL(BASE_URL);
  url.searchParams.set('stdate', start);
  url.searchParams.set('eddate', end);
  url.searchParams.set('cpage', String(page));
  url.searchParams.set('rows', String(rows));
  const dbs = await request(url, fetcher);
  const shows = asArray(dbs.db).map(mapShow).filter(show => show.id && show.title);
  return { month, date, page, rows, hasMore: shows.length === rows, shows };
}

export async function getShow(id, fetcher) {
  const url = new URL(`${BASE_URL}/${id}`);
  const dbs = await request(url, fetcher);
  const row = asArray(dbs.db)[0];
  return row ? mapDetail(row) : null;
}
