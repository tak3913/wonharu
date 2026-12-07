// 원하루 회원 화면(로그인·가입·비밀번호·인증·첫 설정). 폼의 id·data 속성은 세일로 화면과 같아서
// public/js/auth-pages.js가 그대로 동작한다. 문구와 그림만 원하루 스케치북으로 바꾼다.
import { escapeHtml } from './seo.js';
import { safeReturnPath } from '../public/js/auth-client.js';
import { dial } from '../public/js/wonharu/art.js';

const sampleStops = [
  { id: 'a', start: 660, end: 750, title: '점심' },
  { id: 'b', start: 780, end: 900, title: '전시' },
  { id: 'c', start: 915, end: 990, title: '카페' },
  { id: 'd', start: 1000, end: 1080, title: '산책' },
  { id: 'e', start: 1110, end: 1200, title: '저녁' },
];
const visual = (title, text) => `<aside class="auth-visual" aria-hidden="true">
  <div class="auth-visual-dial">${dial(sampleStops, { category: 'date', range: { start: 600, end: 1260 } })}</div>
  <p class="auth-visual-title">${title}</p><p>${text}</p></aside>`;
const shell = (body, { title = '동그라미로 보는 하루', text = '다른 사람의 하루를 구경하고, 나의 하루도 동그랗게 남겨요.' } = {}) =>
  `<section class="auth-layout sketch-page">${visual(title, text)}<div class="auth-panel">${body}</div></section>`;
const status = '<p class="form-status" role="status" aria-live="polite" data-auth-status></p>';
const field = (id, label, input, hint = '') => `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<p class="field-hint" id="${id}-hint">${hint}</p>` : ''}<p class="field-error" id="${id}-error" hidden></p></div>`;
const password = (id, label, autocomplete, hint = '') => field(id, label,
  `<div class="password-field"><input id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" required minlength="8" maxlength="72"${hint ? ` aria-describedby="${id}-hint"` : ''}>
  <button class="password-toggle" type="button" data-toggle-password="${id}" aria-controls="${id}" aria-pressed="false">표시</button></div>`, hint);
const passwordRule = '8자 이상, 영문과 숫자를 함께 사용해주세요.';
const consents = (required = true) => `<fieldset class="consents"><legend class="sr-only">약관 동의</legend>
  <label class="check all"><input type="checkbox" data-consent-all><span>전체 동의 <small>(선택 항목 포함)</small></span></label>
  <label class="check"><input type="checkbox" name="terms"${required ? ' required' : ''} data-consent><span><strong>[필수]</strong> <a class="text-link" href="/terms" target="_blank" rel="noopener">이용약관</a> 동의</span></label>
  <label class="check"><input type="checkbox" name="privacy"${required ? ' required' : ''} data-consent><span><strong>[필수]</strong> <a class="text-link" href="/privacy" target="_blank" rel="noopener">개인정보 수집·이용</a> 동의</span></label>
  <label class="check"><input type="checkbox" name="marketing" data-consent><span>[선택] 새 원하루와 이벤트 소식 받기</span></label>`;
const state = (title, body, actions = '') => shell(`<div class="state-panel auth-state"><h1>${title}</h1><p>${body}</p>${actions ? `<div class="auth-actions">${actions}</div>` : ''}${status}</div>`);

export const wonharuAuthViews = {
  login: next => shell(`<header class="auth-head"><p class="eyebrow">다시 만나서 반가워요</p><h1>로그인</h1><p>그린 하루와 저장한 하루를 이어서 볼 수 있어요.</p></header>
    <p class="notice-inline" data-auth-reason hidden></p>
    <form class="auth-form-v2" id="login-form" method="post" novalidate>
      ${field('login-email', '이메일', '<input id="login-email" name="email" type="email" autocomplete="email" required inputmode="email" maxlength="254">')}
      ${password('login-password', '비밀번호', 'current-password')}
      <div class="auth-row"><label class="check"><input type="checkbox" name="remember" id="login-remember" checked><span>로그인 유지</span></label><a class="text-link small" href="/forgot-password">비밀번호 찾기</a></div>
      ${status}
      <button class="crayon block" type="submit" data-submit>로그인</button>
      <button class="pill block" type="button" data-resend hidden>인증 메일 다시 보내기</button>
    </form>
    <div class="social-block" data-social hidden><p class="divider"><span>또는</span></p><div class="social-list" data-social-list></div></div>
    ${next && next !== '/' ? `<p class="auth-switch"><a class="text-link" href="${escapeHtml(next)}">로그인 없이 돌아가기</a></p>` : ''}
    <p class="auth-switch">아직 회원이 아니신가요? <a class="text-link" href="/signup" data-keep-next>회원가입</a></p>`),

  signup: () => shell(`<header class="auth-head"><p class="eyebrow">새 스케치북 펼치기</p><h1>회원가입</h1><p>꼭 필요한 정보만 받아요.</p></header>
    <form class="auth-form-v2" id="signup-form" method="post" novalidate>
      ${field('signup-email', '이메일', '<input id="signup-email" name="email" type="email" autocomplete="email" required inputmode="email" maxlength="254">')}
      ${password('signup-password', '비밀번호', 'new-password', passwordRule)}
      ${password('signup-confirm', '비밀번호 확인', 'new-password')}
      ${field('signup-nickname', '닉네임', '<input id="signup-nickname" name="nickname" autocomplete="nickname" required minlength="2" maxlength="20" aria-describedby="signup-nickname-hint">', '2~20자, 공개한 하루에 함께 보이는 이름이에요.')}
      ${consents()}<p class="field-hint">만 14세 이상만 가입할 수 있어요. 선택 항목은 동의하지 않아도 가입할 수 있어요.</p></fieldset>
      ${status}
      <button class="crayon block" type="submit" data-submit>가입하고 인증 메일 받기</button>
    </form>
    <div class="social-block" data-social hidden><p class="divider"><span>또는</span></p><div class="social-list" data-social-list></div>
      <p class="field-hint">간편 가입 후 약관 동의와 닉네임 설정을 이어서 진행해요.</p></div>
    <p class="auth-switch">이미 회원이신가요? <a class="text-link" href="/login" data-keep-next>로그인</a></p>`,
    { title: '나의 하루를 동그랗게', text: '하루를 그리고, 사진을 붙이고, 마음에 드는 하루는 따라 해봐요.' }),

  forgot: () => shell(`<header class="auth-head"><h1>비밀번호 찾기</h1><p>가입한 이메일로 비밀번호 재설정 링크를 보내드려요.</p></header>
    <form class="auth-form-v2" id="forgot-form" method="post" novalidate>${field('forgot-email', '이메일', '<input id="forgot-email" name="email" type="email" autocomplete="email" required maxlength="254">')}
    ${status}<button class="crayon block" type="submit" data-submit>재설정 링크 보내기</button></form>
    <p class="auth-switch"><a class="text-link" href="/login">로그인으로 돌아가기</a></p>`),

  reset: () => shell(`<header class="auth-head"><h1>새 비밀번호 설정</h1><p>앞으로 사용할 비밀번호를 입력해주세요.</p></header>
    <div data-reset-ready hidden><form class="auth-form-v2" id="reset-form" method="post" novalidate>
      ${password('reset-password', '새 비밀번호', 'new-password', passwordRule)}${password('reset-confirm', '새 비밀번호 확인', 'new-password')}
      ${status}<button class="crayon block" type="submit" data-submit>비밀번호 변경</button></form></div>
    <div class="state-panel" data-reset-expired hidden><h2>링크가 만료되었어요</h2><p>재설정 링크는 한 번만, 짧은 시간 동안 사용할 수 있어요. 새 링크를 요청해주세요.</p>
      <a class="crayon" href="/forgot-password">새 링크 받기</a></div>
    <p class="form-status" data-reset-checking role="status">링크를 확인하고 있어요.</p>`),

  'verify-email': () => state('메일함을 확인해주세요',
    '<strong data-verify-email>입력한 이메일</strong>로 인증 링크를 보냈어요. 링크를 누르면 가입이 끝나요. 메일이 보이지 않으면 스팸함도 확인해주세요.',
    '<button class="crayon" type="button" data-resend-signup>인증 메일 다시 보내기</button><a class="pill" href="/signup">이메일 다시 입력</a>'),

  confirmed: () => state('이메일 인증이 끝났어요', '이제 나의 하루를 그리고 저장할 수 있어요.', '<a class="crayon" href="/welcome">시작하기</a>'),

  'auth-error': reason => {
    const copy = {
      expired: ['인증 링크가 만료되었어요', '링크는 일정 시간이 지나거나 한 번 사용하면 만료돼요. 새 링크를 받아주세요.', '<a class="crayon" href="/login">로그인하고 인증 메일 다시 받기</a><a class="pill" href="/forgot-password">비밀번호 재설정 링크 받기</a>'],
      oauth: ['간편 로그인을 끝내지 못했어요', '로그인을 취소했거나 연결 중 문제가 생겼어요. 로그인을 시작한 브라우저에서 다시 시도해주세요.', '<a class="crayon" href="/login">다시 로그인</a>'],
      failed: ['이메일 인증을 끝내지 못했어요', '링크가 잘못되었거나 이미 사용되었어요. 로그인해 보거나 새 인증 메일을 받아주세요.', '<a class="crayon" href="/login">로그인</a><a class="pill" href="/signup">다시 가입하기</a>'],
    }[reason] || ['문제가 생겼어요', '잠시 후 다시 시도해주세요.', '<a class="crayon" href="/login">로그인</a>'];
    return state(...copy);
  },

  // 첫 설정: 세일로의 배 단계는 숨기고(값은 기본값으로 보냄) 동의 → 닉네임 → 관심사 → 확인만 보여준다.
  welcome: () => `<section class="auth-layout sketch-page welcome-page" aria-labelledby="welcome-title"><div class="auth-panel">
    <p class="form-status" data-welcome-loading role="status">첫 설정을 불러오고 있어요.</p>
    <form id="welcome-form" method="post" hidden novalidate><ol class="welcome-steps" aria-label="진행 단계"><li data-step-dot="0">동의</li><li data-step-dot="1">닉네임</li><li data-step-dot="2">관심사</li><li data-step-dot="3">시작</li></ol>
    <div class="welcome-step" data-step="0"><h1 id="welcome-title" tabindex="-1">원하루에 오신 것을 환영해요</h1><p>서비스 이용을 위해 필수 약관에 동의해주세요.</p>${consents(false)}</fieldset></div>
    <div class="welcome-step" data-step="1"><h2 tabindex="-1">닉네임을 정해요</h2><p>공개한 하루에 함께 보이는 이름이에요. 나중에 바꿀 수 있어요.</p>
      ${field('welcome-nickname', '닉네임', '<input id="welcome-nickname" name="nickname" required minlength="2" maxlength="20" autocomplete="nickname">', '2~20자로 정해주세요.')}
      <div hidden><div data-boat-preview></div><input id="welcome-boat-name" name="boatName" value="원하루" tabindex="-1">
      <input type="radio" name="design" value="ocean" checked tabindex="-1"><input type="radio" name="design" value="white" tabindex="-1"></div></div>
    <div class="welcome-step" data-step="2"><h2 tabindex="-1">어떤 하루를 좋아하세요?</h2><p>고른 관심사와 지역을 바탕으로 하루를 먼저 보여드려요. 건너뛰어도 괜찮아요.</p>
      <fieldset class="chip-group"><legend>관심 있는 하루</legend><div data-interest-list></div></fieldset>
      <fieldset class="chip-group"><legend>자주 가는 지역 <small>(최대 5곳 · 서울)</small></legend><div data-region-list></div></fieldset></div>
    <div class="welcome-step" data-step="3"><h2 tabindex="-1">준비가 끝났어요</h2><div class="welcome-summary" data-welcome-summary></div></div>
    <p class="form-status" role="status" aria-live="polite" data-auth-status></p>
    <div class="welcome-actions"><button class="pill" type="button" data-welcome-back>이전</button>
      <button class="pill" type="button" data-welcome-skip hidden>건너뛰기</button>
      <button class="crayon" type="button" data-welcome-next>다음</button>
      <button class="crayon" type="submit" data-submit hidden>시작하기</button></div></form></div></section>`,
};

export function wonharuAuthPage(kind, query = {}) {
  if (kind === 'login') return wonharuAuthViews.login(safeReturnPath(String(query.next || '/'), 'https://wonharu.vercel.app'));
  return wonharuAuthViews[kind](kind === 'auth-error' ? escapeHtml(String(query.reason || '')) : undefined);
}
