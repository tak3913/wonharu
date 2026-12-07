import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { correctCultureVenue } from './culture-venues.js';
import { resolveRange } from './date-range.js';

const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, trimValues: true, parseTagValue: false });
const BASES = [
  { url: 'https://apis.data.go.kr/B553457/cultureinfo', list: 'realm2', detail: 'detail2', page: 'PageNo', rows: 'numOfrows' },
  { url: 'https://apis.data.go.kr/B553457/nopenapi/rest/publicperformancedisplays', list: 'realm', detail: 'detail', page: 'cPage', rows: 'rows' },
];
const asArray = value => value == null || value === '' ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'string' ? value : '';

export class CultureError extends Error {
  constructor(message, status = 502, code = '') { super(message); this.status = status; this.code = code; }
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

function dateText(value) {
  const digits = text(value).replace(/\D/g, '');
  return /^\d{8}$/.test(digits) ? `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6)}` : '';
}

function mapExhibition(row) {
  return {
    id: `culture:${text(row.seq)}`,
    source: 'culture',
    kind: 'exhibition',
    title: text(row.title),
    startDate: dateText(row.startDate),
    endDate: dateText(row.endDate),
    venue: text(row.place),
    area: text(row.area),
    address: text(row.placeAddr),
    organizer: text(row.organizer || row.host),
    organizerAddress: text(row.organizerAddress || row.hostAddr),
    schedule: text(row.openingHours || row.showTime),
    closure: text(row.closedDays), price: text(row.price),
    genre: text(row.realmName) || '전시',
    status: '',
    posterUrl: imageUrl(row.thumbnail || row.imgUrl),
  };
}

function mapDetail(row) {
  const latitude = Number(text(row.gpsY).trim() || NaN);
  const longitude = Number(text(row.gpsX).trim() || NaN);
  const infoUrl = safeUrl(row.url);
  return {
    ...mapExhibition(row),
    posterUrl: imageUrl(row.imgUrl || row.thumbnail),
    price: text(row.price),
    synopsis: text(row.contents1),
    ...(Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : {}),
    phone: text(row.phone),
    ticketLinks: infoUrl ? [{ name: '전시 정보 확인', url: infoUrl }] : [],
  };
}

async function request(base, operation, params, fetcher = fetch) {
  const key = process.env.CULTURE_API_KEY?.trim();
  if (!key) throw new CultureError('CULTURE_API_KEY가 설정되지 않았습니다. .env 파일을 확인해주세요.', 503);
  const url = new URL(`${base.url}/${operation}`);
  url.searchParams.set('serviceKey', key);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  let response;
  try { response = await fetcher(url, { signal: AbortSignal.timeout(12000) }); }
  catch { throw new CultureError('문화포털 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.'); }
  const xml = await response.text();
  if (XMLValidator.validate(xml) !== true) throw new CultureError('문화포털 응답을 읽지 못했습니다.');
  const parsed = parser.parse(xml);
  const gateway = parsed.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (gateway) {
    const code = text(gateway.returnReasonCode);
    throw new CultureError(`문화포털 API 요청이 거절되었습니다. (${code || '인증 오류'})`, 502, code);
  }
  const root = parsed.response || parsed.Response || parsed;
  const header = root.header || {};
  const resultCode = text(header.resultCode || header.reseultCode);
  if (resultCode && !['00', '0', '0000'].includes(resultCode)) {
    throw new CultureError(`문화포털 API 요청이 실패했습니다. (${resultCode})`);
  }
  if (!response.ok) throw new CultureError(`문화포털 요청이 실패했습니다. (${response.status})`);
  if (!root.body || typeof root.body !== 'object') throw new CultureError('문화포털 응답 형식이 예상과 다릅니다.');
  return root.body;
}

async function withFallback(operation, paramsFor, fetcher) {
  let unavailable;
  for (const base of BASES) {
    try { return await request(base, base[operation], paramsFor(base), fetcher); }
    catch (error) {
      if (error instanceof CultureError && error.code === '12') { unavailable = error; continue; }
      throw error;
    }
  }
  if (unavailable) throw new CultureError('문화포털에서 기존 전시 API 주소를 제공하지 않습니다. 공공데이터포털의 신청 서비스 URL을 확인해주세요.', 502, '12');
  throw new CultureError('문화포털 API를 사용할 수 없습니다.');
}

export async function listExhibitions({ month, date, from: start, to: end, page = 1, rows = 30, sido }, fetcher) {
  const range = resolveRange({ month, date, from: start, to: end });
  const from = range.from.replaceAll('-', '');
  const to = range.to.replaceAll('-', '');
  const body = await withFallback('list', base => ({
    realmCode: 'D000', from, to, serviceTp: 'A', [base.page]: page, [base.rows]: rows, ...(sido ? { sido } : {}),
  }), fetcher);
  const exhibitions = asArray(body.items?.item).map(row => correctCultureVenue(mapExhibition(row)))
    .filter(item => item.id !== 'culture:' && item.title && item.genre.includes('전시'));
  const total = Number(body.totalCount);
  return { month, date, from: range.from, to: range.to, page, rows, hasMore: Number.isFinite(total) && total > 0 ? page * rows < total : exhibitions.length === rows, exhibitions };
}

export async function getExhibition(id, fetcher) {
  const body = await withFallback('detail', () => ({ seq: id }), fetcher);
  const row = asArray(body.items?.item)[0];
  return row ? correctCultureVenue(mapDetail(row)) : null;
}
