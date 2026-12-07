const corrections = {
  '400748': {
    venue: '주오스트리아 한국문화원',
    address: 'Kärntner Straße 43, 1010 Wien, Austria',
    area: '오스트리아 빈',
    schedule: '월~금 10:00–18:00',
    closedWeekdays: [0, 6],
    closure: '토·일·공휴일 휴관',
    officialUrl: 'https://www.gangnam.go.kr/office/gfac/board/gfac_artcube_02/493/view.do?mid=gfac_artcube_02',
  },
};

export const correctedOutsideSeoul = id => Boolean(corrections[id]);

export function correctCultureVenue(event) {
  const correction = corrections[event.id.split(':').at(-1)];
  if (!correction) return event;
  const { officialUrl, ...venue } = correction;
  return {
    ...event, ...venue, organizer: event.venue, organizerAddress: event.address,
    latitude: null, longitude: null,
    ticketLinks: [{ name: '공식 안내', url: officialUrl }],
  };
}

const venues = new Map([
  ['unaw gallery', { address: '서울 서초구 서초대로74길 11', venueSource: 'https://www.frieze.com/ko/gallery/unaw-gallery' }],
  ['서울아트센터 도암 도암갤러리', {
    address: '서울 종로구 평창문화로 70', venueSource: 'https://doam.me/Location',
    schedule: '화~토 10:00–18:00', closure: '일·월·공휴일 휴관', closedWeekdays: [0, 1], openWeekdays: [2, 3, 4, 5, 6],
  }],
  ['통의동 보안여관', {
    address: '서울 종로구 효자로 33',
    venueSource: 'https://culture.seoul.go.kr/culture/culture/cultureSpace/view.do?facCode=101931&menuNo=200119',
  }],
  ['갤러리허브', {
    address: '서울 성동구 왕십리광장로 17',
    venueSource: 'https://culture.seoul.go.kr/culture/cmmn/file/fileDown.do?atchFileId=3bc4e2a563ca4f6eab8895eff6aa5bba&bbsId=&menuNo=200050#page=2',
  }],
  ['갤러리 지하', { address: '서울 마포구 서강로11길 15 지하 1층', venueSource: 'https://galleryjiha.com/' }],
]);

const inSeoul = value => /^서울(?:특별시|시)?(?:\s|$)/u.test(value?.trim());
const venueName = /갤러리|전시(?:장|관|실)|미술관|박물관|아트센터|문화예술회관|gallery|museum/u;
const foreignPlace = /(?:주[가-힣]+\s*한국문화원|Kärntner Straße|\bWien\b)/iu;

export function seoulCultureVenue(item) {
  const name = item.venue?.trim().toLowerCase();
  if (!name || foreignPlace.test(item.title) || foreignPlace.test(name)) return null;
  if (item.area && !inSeoul(item.area) || item.address && !inSeoul(item.address)) return null;
  if (Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
      && (item.latitude < 37.41 || item.latitude > 37.71 || item.longitude < 126.73 || item.longitude > 127.20)) return null;

  const confirmed = venues.get(name);
  if (confirmed) {
    // A venue name match cannot resolve contradictory street addresses.
    const street = value => value.replace(/^서울(?:특별시|시)?\s*/, '').replaceAll(/\s/g, '');
    if (item.address && !street(item.address).startsWith(street(confirmed.address))
        && !street(confirmed.address).startsWith(street(item.address))) return null;
    return { ...confirmed, ...item, address: item.address || confirmed.address,
      schedule: item.schedule || confirmed.schedule, closure: item.closure || confirmed.closure,
      closedWeekdays: item.closedWeekdays?.length ? item.closedWeekdays : confirmed.closedWeekdays,
      openWeekdays: item.openWeekdays?.length ? item.openWeekdays : item.closedWeekdays?.length ? undefined : confirmed.openWeekdays };
  }

  // An area label or a provider's office isn't evidence of the exhibition venue.
  if (!inSeoul(item.address) || !venueName.test(name) || item.organizer && item.organizer === item.venue) return null;
  return item;
}
