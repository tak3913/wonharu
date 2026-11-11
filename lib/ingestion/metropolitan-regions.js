import registry from '../../data/metropolitan-legal-dong-20260630.json' with { type: 'json' };

const SIDO = new Map([
  ['서울특별시', ['서울특별시', '서울', '1100000000']],
  ['경기도', ['경기도', '경기', '4100000000']],
  ['인천광역시', ['인천광역시', '인천', '2800000000']],
]);
const OTHER_SIDO = /^(?:부산(?:광역시)?|대구(?:광역시)?|광주(?:광역시)?|대전(?:광역시)?|울산(?:광역시)?|세종(?:특별자치시)?|강원(?:특별자치도|도)?|충청[남북]도?|전라[남북]도?|경상[남북]도?|제주(?:특별자치도|도)?)(?:\s|$)/;

export function resolveMetropolitanAddress(address, regions = registry.regions) {
  const value = typeof address === 'string' ? address.trim().replace(/\s+/g, ' ') : '';
  if (!value) return { status: 'review_pending', reason: 'missing_address' };
  // KOPIS still uses the old Seo-gu name for Cheongna-dong. Incheon places
  // Cheongna-dong in Seohae-gu after its July 2026 district reorganization.
  // https://www.incheon.go.kr/mayor_8/MA040101/view?curPage=3&repSeq=DOM_0000000015794845
  const legacyCheongna = /^인천광역시 서구 .+\(청라동\)$/.test(value);
  const lookup = legacyCheongna ? value.replace(/^인천광역시 서구 /, '인천광역시 서해구 ') : value;
  const province = [...SIDO].find(([, [fullName, alias]]) => lookup === alias || lookup === fullName
    || lookup.startsWith(`${alias} `) || lookup.startsWith(`${fullName} `));
  if (!province) return OTHER_SIDO.test(value)
    ? { status: 'excluded', reason: 'outside_metropolitan' }
    : { status: 'review_pending', reason: 'unknown_province' };

  const [sidoName, [fullName, alias, sidoCode]] = province;
  const prefix = lookup.startsWith(`${fullName} `) ? fullName : alias;
  const parts = lookup.slice(prefix.length).trim().split(' ').filter(Boolean);
  const candidates = regions.filter(row => row.sido === sidoName && row.name && row.code !== sidoCode);
  const first = parts[0] || '';
  const second = parts[1] || '';
  if (!first) return { status: 'review_pending', reason: 'missing_sigungu' };
  const city = candidates.find(row => row.name === first);
  const district = city && second ? candidates.find(row => row.name === first + second) : null;
  const direct = candidates.find(row => row.name === first);
  const selected = district || direct;
  if (!selected || (city && /시$/.test(first) && /구$/.test(second) && !district)) {
    return { status: 'review_pending', reason: 'unmatched_official_code' };
  }
  const districtName = district ? second : (/구$/.test(first) ? first : null);
  return {
    status: 'verified',
    address: value,
    sido_code: sidoCode, sido_name: sidoName,
    sigungu_code: selected.code, sigungu_name: district ? `${first} ${second}` : first,
    city_code: district ? city.code : (/시$/.test(first) ? selected.code : null),
    city_name: district ? first : (/시$/.test(first) ? first : null),
    district_code: district ? district.code : (/구$/.test(first) ? selected.code : null),
    district_name: districtName,
    district: districtName,
    address_source: legacyCheongna ? 'KOPIS 공연시설 상세정보; 인천광역시 2026 행정구역 개편' : 'KOPIS 공연시설 상세정보',
  };
}
