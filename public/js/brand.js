export const BRAND = Object.freeze({
  name: '원하루',
  koreanName: '원하루',
  introduction: '동그라미로 보는 하루',
  slogan: '동그라미로 보는 하루',
  description: '다른 사람의 하루를 원형 시간표로 구경하고, 나의 하루도 동그랗게 남겨보세요.',
  logo: '/assets/wonharu/mark.svg',
  whiteLogo: '/assets/wonharu/mark.svg',
  shareImage: '/assets/wonharu/cafe.jpg',
  explorer: '원하루 친구',
  traveler: '원하루 친구',
});

const legacyDefaults = new Map([
  ['DAYLOG 탐험가', BRAND.explorer],
  ['DAYLOG 여행자', BRAND.traveler],
  ['SAIL로 탐험가', BRAND.explorer],
  ['SAIL로 여행자', BRAND.traveler],
]);

export const displayBrandName = name => (legacyDefaults.get(name) ?? name) || BRAND.explorer;
export const brandTitle = title => `${title} | ${BRAND.name}`;
