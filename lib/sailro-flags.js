import { readFileSync } from 'node:fs';

// 세일로 2주 검증용 기능 플래그. 기본값은 config/sailro.json 한 곳에 있고,
// 배포 환경에서는 SAILRO_FLAGS="community:on,shipyard:off" 형식으로 덮어쓴다.
// true(on) = 기능이 보인다. 숨긴 기능의 코드는 지우지 않는다.
const config = JSON.parse(readFileSync(new URL('../config/sailro.json', import.meta.url), 'utf8'));
export const FLAG_NAMES = Object.freeze(Object.keys(config.flags));
export const FLAG_LABELS = Object.freeze({
  validationHome: '추천 항로와 이번 주 서울 행사 홈(끄면 기존 코스 홈)',
  community: '다녀온 기록(항해일지·커뮤니티 피드·탐험가 프로필)',
  shipyard: '나의 배(배 이름·디자인 꾸미기)',
  achievements: '업적·보상·탐험 도감',
  createCourse: '코스 만들기(사용자 코스 제작)',
  social: '팔로우·리뷰·평점·알림',
  storyPreview: '배가 장소를 지나가는 코스 미리보기 애니메이션',
  eventSearch: '공연·전시 검색(/explore)',
});

export function parseFlagOverrides(value = '') {
  const result = {};
  for (const part of String(value).split(',')) {
    const [name, raw] = part.split(/[:=]/).map(item => item?.trim());
    if (!name || !FLAG_NAMES.includes(name)) continue;
    if (['1', 'on', 'true', 'yes'].includes(String(raw).toLowerCase())) result[name] = true;
    else if (['0', 'off', 'false', 'no'].includes(String(raw).toLowerCase())) result[name] = false;
  }
  return result;
}

export function flags(env = process.env) {
  return { ...config.flags, ...parseFlagOverrides(env.SAILRO_FLAGS) };
}
export const enabled = (name, env) => flags(env)[name] === true;
export const neighborhoods = () => config.neighborhoods;
export const configKakaoKey = () => config.kakao?.jsKey || '';
// <html data-off="..."> 값. CSS(public/css/sailro.css)가 꺼진 기능의 링크·버튼을 숨긴다.
export const offList = (env) => Object.entries(flags(env)).filter(([, on]) => !on).map(([name]) => name).join(' ');

// 꺼진 기능의 화면 주소. 직접 들어오면 홈으로 보낸다.
const guarded = [
  [/^\/(community|explorers|journals|profile-settings)(\/|$)/, 'community'],
  [/^\/shipyard(\/|$)/, 'shipyard'],
  [/^\/collection(\/|$)/, 'achievements'],
  [/^\/create-course(\/|$)/, 'createCourse'],
  [/^\/notifications(\/|$)/, 'social'],
  [/^\/explore(\.html)?(\/|$)/, 'eventSearch'],
];
export function blockedFlag(path, env) {
  const current = flags(env);
  const match = guarded.find(([pattern]) => pattern.test(path.toLowerCase()));
  return match && current[match[1]] === false ? match[1] : null;
}
export function flagGuard(req, res, next) {
  if (!['GET', 'HEAD'].includes(req.method) || !blockedFlag(req.path)) return next();
  res.set('Cache-Control', 'no-store').redirect(302, '/');
}
