import { BRAND } from '../public/js/brand.js';
// Design review page (/design-review). Development only: it is served when DAYLOG_DESIGN_REVIEW=1 and the
// process is neither on Vercel nor NODE_ENV=production. Review accounts exist only in the isolated review
// server (scripts/daylog-review-server.js), whose fake Auth accepts them; the real Supabase never does.
import { escapeHtml } from './seo.js';

export const reviewEnabled = (env = process.env) => env.DAYLOG_DESIGN_REVIEW === '1' && !env.VERCEL && env.NODE_ENV !== 'production';

let review = { isolated: false, accounts: [], ids: {} };
export function setReview(data) { review = { ...review, ...data }; }

const screens = ids => [
  ['메인 서비스', [
    ['메인', '/', 'out'], ['코스 탐험', '/discover', 'out'],
    ['코스 상세', ids.course ? '/courses/' + ids.course : '', 'out'],
    ['코스 제작', '/create-course?new=1', 'creator'], ['나의 일정(달력)', '/calendar', 'member'],
  ]],
  ['회원 서비스', [
    ['로그인', '/login', 'out'], ['로그인 필요 안내', '/login?reason=required&next=%2Fmy-log', 'out'], ['세션 만료 안내', '/login?reason=expired', 'out'],
    ['회원가입', '/signup', 'out'], ['이메일 인증 대기', '/auth/verify-email', 'out'], ['이메일 인증 완료', '/auth/confirmed', 'out'],
    ['인증 링크 만료', '/auth/error?reason=expired', 'out'], ['간편 로그인 오류', '/auth/error?reason=oauth', 'out'],
    ['비밀번호 찾기', '/forgot-password', 'out'], ['비밀번호 재설정(만료 링크)', '/reset-password', 'out'],
    ['첫 출항 온보딩', '/welcome', 'new'], ['마이로그', '/my-log', 'member'], ['마이로그 · 기록 없음', '/my-log', 'empty'],
    ['프로필 편집', '/profile-settings', 'member'], ['계정 설정', '/settings', 'member'],
  ]],
  ['항해 서비스', [
    ['항해 진행', ids.activeVoyage ? '/voyages/' + ids.activeVoyage : '', 'member'],
    ['항해 완료', ids.completedVoyage ? '/voyages/' + ids.completedVoyage : '', 'member'],
    ['항해일지 작성', ids.completedVoyage ? '/voyages/' + ids.completedVoyage + '?view=journal' : '', 'member'],
    ['공개 항해일지', ids.completedVoyage ? '/journals/' + ids.completedVoyage : '', 'out'],
    ['마이로그 · 진행 중 항해', '/my-log?tab=voyages', 'member'], ['마이로그 · 완료한 항해', '/my-log?tab=completed', 'member'],
    ['조선소(나의 배)', '/shipyard', 'member'], ['탐험 도감', '/collection', 'member'], ['업적', '/collection?tab=achievements', 'member'],
  ]],
  ['커뮤니티', [
    ['항해일지 피드', '/community', 'out'], ['항해일지 피드(로그인)', '/community', 'member'],
    ['탐험가 프로필', ids.explorer ? '/explorers/' + ids.explorer : '', 'member'], ['알림', '/notifications', 'creator'],
  ]],
  ['관리자', [
    ['운영 관리', '/operations', 'admin'], ['신고 검토', '/community/reports', 'admin'], ['행사 관리(기존 화면)', '/admin.html', 'out'],
  ]],
];

export function reviewBody() {
  const accounts = review.accounts;
  const account = key => accounts.find(item => item.key === (key === 'admin' ? 'creator' : key));
  const open = (href, key) => {
    const who = account(key);
    if (!href) return '<span class="review-missing">검수 데이터 없음</span>';
    if (key === 'out' || !review.isolated) return `<a class="button secondary small" href="${escapeHtml(href)}" data-review-as="" data-href="${escapeHtml(href)}">${key === 'out' ? '비로그인으로 열기' : '열기'}</a>`;
    return `<a class="button primary small" href="${escapeHtml(href)}" data-review-as="${escapeHtml(who?.email || '')}" data-href="${escapeHtml(href)}">${escapeHtml(who?.label || '회원')}으로 열기</a>`;
  };
  return `<section class="frame review-page">
  <header class="community-title"><p class="eyebrow">개발 환경 전용</p><h1>${BRAND.name} 화면 검수</h1>
    <p>${review.isolated ? '격리된 검수용 데이터베이스와 가짜 인증 서버로 실행 중이에요. 여기서 만든 데이터는 운영 DB에 저장되지 않아요.' : '실제 Supabase에 연결된 로컬 서버예요. 검수 계정 전환은 비활성화되어 있어요(직접 로그인해서 확인).'}</p></header>
  <p class="form-status" data-tone="info" data-review-session role="status">현재 세션을 확인하고 있어요.</p>
  ${review.isolated ? `<section class="review-panel"><h2>검수 계정</h2><div class="review-accounts">
    <button class="button secondary small" type="button" data-review-as="" data-href="">비로그인</button>
    ${accounts.map(item => `<button class="button secondary small" type="button" data-review-as="${escapeHtml(item.email)}" data-href=""><strong>${escapeHtml(item.label)}</strong> <small>${escapeHtml(item.description)}</small></button>`).join('')}</div>
    <h2>화면 상태</h2><div class="review-accounts" role="group" aria-label="화면 상태">
    <button class="button secondary small" type="button" data-review-mode="">정상</button>
    <button class="button secondary small" type="button" data-review-mode="slow">로딩(API 4초 지연)</button>
    <button class="button secondary small" type="button" data-review-mode="error">오류(API 503)</button></div>
    <p class="field-hint">상태는 이 브라우저에만 쿠키로 적용돼요. 검수를 마치면 "정상"으로 돌려주세요.</p></section>` : ''}
  ${screens(review.ids).map(([group, items]) => `<section class="review-panel"><h2>${group}</h2><ul class="review-list">
    ${items.map(([name, href, key]) => `<li><div><strong>${name}</strong><code>${escapeHtml(href || '-')}</code></div>${open(href, key)}</li>`).join('')}</ul></section>`).join('')}
  </section><script src="/js/design-review.js" defer></script>`;
}
