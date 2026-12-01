export const BRAND = Object.freeze({
  name: 'SAIL로',
  koreanName: '세일로',
  introduction: '도시를 항해하는 새로운 방법',
  slogan: '누군가의 항로, 나만의 모험.',
  description: '다른 사람의 경험을 따라, 새로운 여행을 떠나보세요.',
  logo: '/assets/brand/logo.svg',
  whiteLogo: '/assets/brand/logo-white.svg',
  shareImage: '/assets/brand/share.jpg',
  explorer: 'SAIL로 탐험가',
  traveler: 'SAIL로 여행자',
});

const legacyDefaults = new Map([
  ['DAYLOG 탐험가', BRAND.explorer],
  ['DAYLOG 여행자', BRAND.traveler],
]);

export const displayBrandName = name => (legacyDefaults.get(name) ?? name) || BRAND.explorer;
export const brandTitle = title => `${title} | ${BRAND.name}`;
