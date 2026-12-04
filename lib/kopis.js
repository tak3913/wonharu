import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { resolveRange } from './date-range.js';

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

// 두 제공처 이미지 서버는 https를 지원한다(2026-11-11 확인). https 페이지의 혼합 콘텐츠 경고를 피한다.
const HTTPS_IMAGE_HOSTS = new Set(['www.kopis.or.kr', 'kopis.or.kr', 'www.culture.go.kr', 'culture.go.kr']);
function imageUrl(value) {
  const href = safeUrl(value);
  if (!href) return null;
  const url = new URL(href);
  if (url.protocol === 'http:' && HTTPS_IMAGE_HOSTS.has(url.hostname)) url.protocol = 'https:';
  return url.href;
}

function mapShow(row) {
  return {
    id: text(row.mt20id), source: 'kopis', kind: 'performance', title: text(row.prfnm), startDate: text(row.prfpdfrom),
    endDate: text(row.prfpdto), venue: text(row.fcltynm), area: text(row.area),
    genre: text(row.genrenm), status: text(row.prfstate), posterUrl: imageUrl(row.poster),
  };
}

function mapDetail(row) {
  return {
    ...mapShow(row), cast: text(row.prfcast), crew: text(row.prfcrew),
    runtime: text(row.prfruntime), age: text(row.prfage), price: text(row.pcseguidance),
    schedule: text(row.dtguidance), synopsis: text(row.sty),
    images: asArray(row.styurls?.styurl).map(imageUrl).filter(Boolean),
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

// signgucode: KOPIS 시도 코드(서울 11). 기존 호출은 넘기지 않으므로 전국 조회 그대로다.
export async function listShows({ month, date, from, to, page = 1, rows = 30, signgucode }, fetcher) {
  const range = resolveRange({ month, date, from, to });
  const start = range.from.replaceAll('-', '');
  const end = range.to.replaceAll('-', '');
  const url = new URL(BASE_URL);
  url.searchParams.set('stdate', start);
  url.searchParams.set('eddate', end);
  url.searchParams.set('cpage', String(page));
  url.searchParams.set('rows', String(rows));
  if (signgucode) url.searchParams.set('signgucode', String(signgucode));
  const dbs = await request(url, fetcher);
  const shows = asArray(dbs.db).map(mapShow).filter(show => show.id && show.title);
  return { month, date, from: range.from, to: range.to, page, rows, hasMore: shows.length === rows, shows };
}

export async function getShow(id, fetcher) {
  const url = new URL(`${BASE_URL}/${id}`);
  const dbs = await request(url, fetcher);
  const row = asArray(dbs.db)[0];
  return row ? mapDetail(row) : null;
}
