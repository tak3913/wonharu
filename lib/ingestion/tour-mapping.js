// TourAPI 행사 → 덕질달력 초안 후보. 카테고리는 TourAPI 분류가 명확한 경우만 정하고 나머지는 관리자 판단으로 남긴다.
import { resolveMetropolitanAddress } from './metropolitan-regions.js';
import { METRO_REGIONS } from './tour-source.js';

const str = value => typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
const ymd = value => {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(str(value));
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null;
};
const number = value => { const parsed = Number(value); return str(value) && Number.isFinite(parsed) ? parsed : null; };
const httpsImage = value => {
  try {
    const url = new URL(str(value));
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (url.hostname.endsWith('visitkorea.or.kr')) url.protocol = 'https:';
    return url.href;
  } catch { return null; }
};
// detailCommon2의 homepage는 HTML 조각(<a href="...">)으로 오는 경우가 있다.
const homepage = value => {
  const href = /href=["']([^"']+)["']/i.exec(str(value))?.[1] || str(value).match(/https?:\/\/[^\s"'<>]+/)?.[0];
  try { const url = new URL(href); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; }
};
const plain = value => str(value).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

// 2026-11-11 실제 42건 확인 결과: EV01(축제)만 분류가 정확했다. EV030400에는 마켓 외에 투어·달리기·의식·세일 행사가
// 섞여 있어 자동 지정하지 않는다. 마켓은 행사명 키워드로 '추천'만 하고 최종 카테고리는 관리자가 정한다.
const MARKET_TITLE = /마켓|플리|벼룩|장터|야시장|\b장\(場\)|, 장\(/;
// 박람회·페어는 시험적으로 '축제' 추천에 포함한다(2026-11-11 사용자 결정). 장르를 '박람회'로 남겨 나중에 한 번에 걸러낼 수 있다.
const EXPO_TITLE = /박람회|페어|엑스포|expo|fair/i;
export function classifyTourEvent(item, { includeExpo = true } = {}) {
  const code = str(item?.lclsSystm3) || str(item?.lclsSystm2) || str(item?.lclsSystm1);
  if (code.startsWith('EV01')) return { category: 'festival', suggested: 'festival', basis: `TourAPI 분류 ${code}(축제)` };
  if (code === 'EV030200' || EXPO_TITLE.test(str(item?.title))) {
    return includeExpo
      ? { category: null, suggested: 'festival', genre: '박람회', basis: `박람회·페어(TourAPI 분류 ${code || '없음'}): 시험 포함, 관리자 확인 필요` }
      : { category: null, suggested: null, excluded: true, basis: `박람회·페어(TourAPI 분류 ${code || '없음'}): 제외 설정` };
  }
  if (MARKET_TITLE.test(str(item?.title))) return { category: null, suggested: 'flea_market', basis: `행사명 키워드(마켓) · TourAPI 분류 ${code || '없음'}: 관리자 확인 필요` };
  if (/축제|페스티벌|festival/i.test(str(item?.title))) return { category: null, suggested: 'festival', basis: `행사명 키워드(축제) · TourAPI 분류 ${code || '없음'}: 관리자 확인 필요` };
  return { category: null, suggested: null, basis: code ? `TourAPI 분류 ${code}: 카테고리 관리자 판단 필요` : 'TourAPI 분류 없음' };
}

export function mapTourEvent(item, { common = null, intro = null, today, includeExpo = true, collectedAt = new Date().toISOString() } = {}) {
  const externalId = str(item?.contentid);
  const title = plain(item?.title);
  if (!/^\d+$/.test(externalId) || !title) return { disposition: 'review_pending', reason: 'missing_identity' };
  if (!Object.hasOwn(METRO_REGIONS, str(item.lDongRegnCd))) return { disposition: 'excluded', reason: 'outside_metropolitan', externalId, title };
  const startDate = ymd(item.eventstartdate);
  const endDate = ymd(item.eventenddate);
  if (!startDate || !endDate || endDate < startDate) return { disposition: 'review_pending', reason: 'invalid_event_dates', externalId, title };
  if (today && endDate < today) return { disposition: 'excluded', reason: 'already_ended', externalId, title };
  const address = [str(item.addr1), str(item.addr2)].filter(Boolean).join(' ');
  const region = resolveMetropolitanAddress(str(item.addr1));
  const { category, suggested, genre, excluded, basis } = classifyTourEvent(item, { includeExpo });
  if (excluded) return { disposition: 'excluded', reason: 'expo_excluded', externalId, title };
  const lon = number(item.mapx);
  const lat = number(item.mapy);
  const coordinates = lat != null && lon != null && lat >= 33 && lat <= 39 && lon >= 124 && lon <= 132;
  const venueName = plain(intro?.eventplace);
  const official = homepage(intro?.eventhomepage) || homepage(common?.homepage);
  const description = plain(common?.overview) || null;
  const problems = [];
  if (!category) problems.push('카테고리 미정');
  if (region.status !== 'verified') problems.push(`지역 확인 필요(${region.reason})`);
  if (!venueName) problems.push('장소명 없음');
  if (!description) problems.push('설명 없음');
  // 지역 코드는 주소가 공식 법정동과 맞을 때만 채운다. 위치(좌표) 검증은 항상 관리자가 한다.
  const regionFields = region.status === 'verified' ? { ...region, address_source: '한국관광공사 TourAPI 행사정보(주소 자동 대조)' } : {};
  delete regionFields.status;
  const venue = {
    name: venueName || null, address: address || null, district: null,
    latitude: coordinates ? lat : null, longitude: coordinates ? lon : null,
    sido_code: null, sido_name: null, sigungu_code: null, sigungu_name: null, city_code: null, city_name: null,
    district_code: null, district_name: null, address_source: '한국관광공사 TourAPI 행사정보',
    ...regionFields, region_status: region.status === 'verified' ? 'verified' : 'unverified',
  };
  // 장소명·주소가 없으면 DB 장소를 만들 수 없어 저장하지 않고 기록만 남긴다.
  const writable = Boolean(venue.name && venue.address);
  return {
    disposition: !writable ? 'review_pending' : problems.length ? 'needs_review' : 'ready',
    reason: !writable ? 'missing_venue' : problems.join(', ') || null,
    externalId, title, categoryBasis: basis, suggestedCategory: suggested,
    regionCheck: region.status === 'verified' ? { status: 'verified', sido: region.sido_name, sigungu: region.sigungu_name } : { status: region.status, reason: region.reason },
    // 카테고리를 정하지 못한 행사는 '미분류'로 저장한다. DB 제약상 미분류는 게시할 수 없다.
    event: {
      title, category: category || 'unclassified', description, operation_status: 'unknown',
      poster_url: httpsImage(item.firstimage), start_date: startDate, end_date: endDate,
      details: {
        performance_form: 'unknown', genre: genre || null,
        schedule_text: plain(intro?.playtime) || null, price: plain(intro?.usetimefestival) || null,
        age: plain(intro?.agelimit) || null, official_url: official,
        source_name: '한국관광공사 TourAPI', image_copyright: str(item.cpyrhtDivCd) || null,
        organizer: plain(intro?.sponsor1) || null, contact: plain(intro?.sponsor1tel) || str(item.tel) || null,
        suggested_category: suggested || null,
      },
    },
    venue,
    eventSource: { provider: 'tourapi', external_id: externalId, last_collected_at: collectedAt },
    sourceModifiedAt: str(item.modifiedtime) || null,
  };
}
