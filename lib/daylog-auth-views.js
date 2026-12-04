import { BRAND } from '../public/js/brand.js';
// Server-rendered markup for DAYLOG member screens. public/js/auth-pages.js adds the behaviour.
import { escapeHtml } from './seo.js';
import { enabled } from './sailro-flags.js';

const brand = `<img class="day-brand" src="${BRAND.logo}" alt="${BRAND.name}" width="516" height="180">`;
const visual = (title, text) => `<aside class="auth-visual" aria-hidden="true">
  <img class="auth-visual-logo" src="${BRAND.whiteLogo}" alt="" width="516" height="180">
  <div class="auth-visual-art"><img class="auth-route" src="/assets/daylog/dotted-route.svg" alt=""><img class="auth-boat" src="/assets/daylog/sailboat.svg" alt="">
    <img class="auth-wave" src="/assets/daylog/wave-pattern.svg" alt=""><span class="auth-star one">✦</span><span class="auth-star two">✧</span></div>
  <div class="auth-visual-copy"><p class="auth-visual-title">${title}</p><p>${text}</p><p class="auth-visual-en">${BRAND.introduction}</p></div></aside>`;
const shell = (body, { title = BRAND.slogan, text = BRAND.description } = {}) =>
  `<section class="auth-layout">${visual(title, text)}<div class="auth-panel"><a class="auth-mobile-brand" href="/" aria-label="${BRAND.name} 홈">${brand}</a>${body}</div></section>`;
const status = '<p class="form-status" role="status" aria-live="polite" data-auth-status></p>';
const field = (id, label, input, hint = '') => `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<p class="field-hint" id="${id}-hint">${hint}</p>` : ''}<p class="field-error" id="${id}-error" hidden></p></div>`;
const password = (id, label, autocomplete, hint = '') => field(id, label,
  `<div class="password-field"><input id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" required minlength="8" maxlength="72"${hint ? ` aria-describedby="${id}-hint"` : ''}>
  <button class="password-toggle" type="button" data-toggle-password="${id}" aria-controls="${id}" aria-pressed="false">표시</button></div>`, hint);
const passwordRule = '8자 이상, 영문과 숫자를 함께 사용해주세요.';

export const authViews = {
  login: () => shell(`<header class="auth-head"><p class="eyebrow">다시 만나서 반가워요</p><h1>로그인</h1><p>저장한 항로와 항해 기록을 이어서 볼 수 있어요.</p></header>
    <p class="notice-inline" data-auth-reason hidden></p>
    <form class="auth-form-v2" id="login-form" method="post" novalidate>
      ${field('login-email', '이메일', '<input id="login-email" name="email" type="email" autocomplete="email" required inputmode="email" maxlength="254">')}
      ${password('login-password', '비밀번호', 'current-password')}
      <div class="auth-row"><label class="check"><input type="checkbox" name="remember" id="login-remember" checked><span>로그인 유지</span></label><a class="text-link small" href="/forgot-password">비밀번호 찾기</a></div>
      ${status}
      <button class="button primary block" type="submit" data-submit>로그인</button>
      <button class="button secondary block" type="button" data-resend hidden>인증 메일 다시 보내기</button>
    </form>
    <div class="social-block" data-social hidden><p class="divider"><span>또는</span></p><div class="social-list" data-social-list></div></div>
    <p class="auth-switch">아직 회원이 아니신가요? <a class="text-link" href="/signup" data-keep-next>회원가입</a></p>`),

  signup: () => shell(`<header class="auth-head"><p class="eyebrow">첫 출항 준비</p><h1>회원가입</h1><p>꼭 필요한 정보만 받아요. 가입 후 나만의 배를 준비해요.</p></header>
    <form class="auth-form-v2" id="signup-form" method="post" novalidate>
      ${field('signup-email', '이메일', '<input id="signup-email" name="email" type="email" autocomplete="email" required inputmode="email" maxlength="254">')}
      ${password('signup-password', '비밀번호', 'new-password', passwordRule)}
      ${password('signup-confirm', '비밀번호 확인', 'new-password')}
      ${field('signup-nickname', '닉네임', '<input id="signup-nickname" name="nickname" autocomplete="nickname" required minlength="2" maxlength="20" aria-describedby="signup-nickname-hint">', '2~20자, 다른 탐험가에게 보이는 이름이에요.')}
      <fieldset class="consents"><legend class="sr-only">약관 동의</legend>
        <label class="check all"><input type="checkbox" data-consent-all><span>전체 동의 <small>(선택 항목 포함)</small></span></label>
        <label class="check"><input type="checkbox" name="terms" required data-consent><span><strong>[필수]</strong> <a class="text-link" href="/terms" target="_blank" rel="noopener">이용약관</a> 동의</span></label>
        <label class="check"><input type="checkbox" name="privacy" required data-consent><span><strong>[필수]</strong> <a class="text-link" href="/privacy" target="_blank" rel="noopener">개인정보 수집·이용</a> 동의</span></label>
        <label class="check"><input type="checkbox" name="marketing" data-consent><span>[선택] 새 코스와 이벤트 소식 받기</span></label>
        <p class="field-hint">만 14세 이상만 가입할 수 있어요. 선택 항목은 동의하지 않아도 가입할 수 있어요.</p>
      </fieldset>
      ${status}
      <button class="button primary block" type="submit" data-submit>가입하고 인증 메일 받기</button>
    </form>
    <div class="social-block" data-social hidden><p class="divider"><span>또는</span></p><div class="social-list" data-social-list></div>
      <p class="field-hint">간편 가입 후 약관 동의와 프로필 설정을 이어서 진행해요.</p></div>
    <p class="auth-switch">이미 회원이신가요? <a class="text-link" href="/login" data-keep-next>로그인</a></p>`,
    { title: '나만의 배로 떠나는 첫 항해', text: '코스를 저장하고, 방문을 기록하고, 하루를 항해일지로 남겨요.' }),

  forgot: () => shell(`<header class="auth-head"><h1>비밀번호 찾기</h1><p>가입한 이메일로 비밀번호 재설정 링크를 보내드려요.</p></header>
    <form class="auth-form-v2" id="forgot-form" method="post" novalidate>${field('forgot-email', '이메일', '<input id="forgot-email" name="email" type="email" autocomplete="email" required maxlength="254">')}
    ${status}<button class="button primary block" type="submit" data-submit>재설정 링크 보내기</button></form>
    <p class="auth-switch"><a class="text-link" href="/login">로그인으로 돌아가기</a></p>`),

  reset: () => shell(`<header class="auth-head"><h1>새 비밀번호 설정</h1><p>앞으로 사용할 비밀번호를 입력해주세요.</p></header>
    <div data-reset-ready hidden><form class="auth-form-v2" id="reset-form" method="post" novalidate>
      ${password('reset-password', '새 비밀번호', 'new-password', passwordRule)}${password('reset-confirm', '새 비밀번호 확인', 'new-password')}
      ${status}<button class="button primary block" type="submit" data-submit>비밀번호 변경</button></form></div>
    <div class="state-panel" data-reset-expired hidden><h2>링크가 만료되었어요</h2><p>재설정 링크는 한 번만, 짧은 시간 동안 사용할 수 있어요. 새 링크를 요청해주세요.</p>
      <a class="button primary" href="/forgot-password">새 링크 받기</a></div>
    <p class="form-status" data-reset-checking role="status">링크를 확인하고 있어요.</p>`),

  'verify-email': () => shell(`<div class="state-panel auth-state"><img src="/assets/daylog/compass.svg" alt="" width="56" height="56">
    <h1>메일함을 확인해주세요</h1><p><strong data-verify-email>입력한 이메일</strong>로 인증 링크를 보냈어요. 링크를 누르면 가입이 완료돼요.</p>
    <ul class="hint-list"><li>메일이 보이지 않으면 스팸함을 확인해주세요.</li><li>링크는 가입을 시작한 기기에서 여는 것이 가장 안전해요.</li></ul>
    ${status}<div class="editor-actions center"><button class="button primary" type="button" data-resend-signup>인증 메일 다시 보내기</button><a class="button secondary" href="/signup">이메일 다시 입력</a></div></div>`),

  confirmed: () => shell(`<div class="state-panel auth-state"><img src="/assets/daylog/sailboat.svg" alt="" width="64" height="64">
    <h1>이메일 인증이 완료되었어요</h1><p>이제 나만의 배를 준비하고 첫 항해를 떠날 수 있어요.</p>
    <a class="button primary" href="/welcome">첫 출항 준비하기</a></div>`),

  'auth-error': reason => {
    const copy = {
      expired: ['인증 링크가 만료되었어요', '링크는 일정 시간이 지나거나 한 번 사용하면 만료돼요. 새 링크를 받아주세요.', '<a class="button primary" href="/login">로그인하고 인증 메일 다시 받기</a><a class="button secondary" href="/forgot-password">비밀번호 재설정 링크 받기</a>'],
      oauth: ['간편 로그인을 완료하지 못했어요', '로그인을 취소했거나 연결 중 문제가 생겼어요. 로그인을 시작한 브라우저에서 다시 시도해주세요.', '<a class="button primary" href="/login">다시 로그인</a>'],
      failed: ['이메일 인증을 완료하지 못했어요', '링크가 잘못되었거나 이미 사용되었어요. 로그인해 보거나 새 인증 메일을 받아주세요.', '<a class="button primary" href="/login">로그인</a><a class="button secondary" href="/signup">다시 가입하기</a>'],
    }[reason] || ['문제가 생겼어요', '잠시 후 다시 시도해주세요.', '<a class="button primary" href="/login">로그인</a>'];
    return shell(`<div class="state-panel auth-state error-state"><img src="/assets/daylog/compass.svg" alt="" width="56" height="56"><h1>${copy[0]}</h1><p>${copy[1]}</p><div class="editor-actions center">${copy[2]}</div></div>`);
  },

  welcome: () => `<section class="frame onboarding-flow" aria-labelledby="welcome-title"><p class="form-status" data-welcome-loading role="status">항해 준비를 불러오고 있어요.</p>
    <form id="welcome-form" method="post" hidden novalidate><ol class="welcome-steps" aria-label="진행 단계"><li data-step-dot="0">동의</li><li data-step-dot="1">나의 배</li><li data-step-dot="2">관심사</li><li data-step-dot="3">첫 출항</li></ol>
    <div class="welcome-step" data-step="0"><h1 id="welcome-title">${BRAND.name}에 오신 것을 환영해요</h1><p>서비스 이용을 위해 필수 약관에 동의해주세요.</p>
      <fieldset class="consents"><legend class="sr-only">약관 동의</legend>
        <label class="check all"><input type="checkbox" data-consent-all><span>전체 동의 <small>(선택 항목 포함)</small></span></label>
        <label class="check"><input type="checkbox" name="terms" data-consent><span><strong>[필수]</strong> <a class="text-link" href="/terms" target="_blank" rel="noopener">이용약관</a> 동의</span></label>
        <label class="check"><input type="checkbox" name="privacy" data-consent><span><strong>[필수]</strong> <a class="text-link" href="/privacy" target="_blank" rel="noopener">개인정보 수집·이용</a> 동의</span></label>
        <label class="check"><input type="checkbox" name="marketing" data-consent><span>[선택] 새 코스와 이벤트 소식 받기</span></label></fieldset></div>
    <div class="welcome-step" data-step="1"><p class="eyebrow">STEP 1</p><h2>${enabled('shipyard') ? '나의 첫 배를 준비해요' : '닉네임을 정해요'}</h2><p>${enabled('shipyard') ? '항해 지도와 항해일지에 함께할 배예요. 언제든 조선소에서 바꿀 수 있어요.' : '다른 사람에게 보이는 이름이에요. 나중에 바꿀 수 있어요.'}</p>
      <div class="welcome-boat"><div class="welcome-boat-preview" data-boat-preview data-flag="shipyard"></div><div class="welcome-fields">
        ${field('welcome-nickname', '닉네임', '<input id="welcome-nickname" name="nickname" required minlength="2" maxlength="20" autocomplete="nickname">', '2~20자, 다른 탐험가에게 보이는 이름이에요.')}
        <div data-flag="shipyard">${field('welcome-boat-name', '배 이름', '<input id="welcome-boat-name" name="boatName" required maxlength="40" value="나의 첫 돛단배">')}</div>
        <fieldset class="choice-row" data-flag="shipyard"><legend>기본 배 디자인</legend>
          <label class="choice"><input type="radio" name="design" value="ocean" checked><span>오션 블루</span></label>
          <label class="choice"><input type="radio" name="design" value="white"><span>클라우드 화이트</span></label></fieldset></div></div></div>
    <div class="welcome-step" data-step="2"><p class="eyebrow">STEP 2 · 선택</p><h2>어떤 하루를 좋아하세요?</h2><p>고른 관심사와 지역을 바탕으로 코스를 먼저 보여드려요. 건너뛰어도 괜찮아요.</p>
      <fieldset class="chip-group"><legend>관심 있는 코스 테마</legend><div data-interest-list></div></fieldset>
      <fieldset class="chip-group"><legend>선호 지역 <small>(최대 5곳 · 서울)</small></legend><div data-region-list></div></fieldset></div>
    <div class="welcome-step" data-step="3"><p class="eyebrow">STEP 3</p><h2>준비가 끝났어요</h2><div class="welcome-summary" data-welcome-summary></div></div>
    <p class="form-status" role="status" aria-live="polite" data-auth-status></p>
    <div class="welcome-actions"><button class="button secondary" type="button" data-welcome-back>이전</button>
      <button class="button quiet" type="button" data-welcome-skip hidden>건너뛰기</button>
      <button class="button primary" type="button" data-welcome-next>다음</button>
      <button class="button primary" type="submit" data-submit hidden>시작하기</button></div></form></section>`,

  settings: () => `<section class="frame settings-page"><header class="community-title"><h1>내 정보</h1><p>로그인, 알림, 공개 범위와 계정을 관리해요.</p></header>
    <p class="form-status" role="status" aria-live="polite" data-auth-status></p>
    <div class="settings-layout"><nav class="settings-nav" aria-label="설정 메뉴"><a href="#account">계정</a><a href="#service">서비스</a><a href="#support">고객 지원</a><a href="#manage">계정 관리</a></nav>
    <div class="settings-body" data-settings-body><div class="skeleton-list" aria-hidden="true"><div class="skeleton"></div><div class="skeleton"></div></div></div></div></section>`,
};

export function authPage(kind, query = {}) {
  const view = authViews[kind];
  return view(kind === 'auth-error' ? escapeHtml(String(query.reason || '')) : undefined);
}
