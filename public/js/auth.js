import { displayBrandName } from './brand.js';
import { createAuthClient, startOAuth, safeReturnPath } from './auth-client.js';
import { mountMemberPage, readableError } from './auth-pages.js';

// Shared auth core for every page. DAYLOG pages use the header member menu and /login;
// legacy calendar pages that still contain #authModal keep their modal flow.
const $ = id => document.getElementById(id);
let client, config;
let currentUser = null;
let courseAccessToken;
let recovering = false;
const memberPages = ['login','signup','forgot','reset','verify-email','confirmed','auth-error','welcome','settings'];
const page = document.querySelector('main[data-page]')?.dataset.page;
// signOut clears the local session after account deletion (the server already revoked the user).
window.daylogAuth = {
  token: () => courseAccessToken,
  signOut: () => client?.auth.signOut({ scope: 'local' }),
  client: () => client, config: () => config, user: () => currentUser,
};

const nextPath = () => safeReturnPath(new URLSearchParams(location.search).get('next') || '/', location.origin);
const here = () => location.pathname + location.search;

function renderHeader(user) {
  document.documentElement.dataset.auth = user ? 'in' : 'out';
  for (const link of document.querySelectorAll('[data-login-link]')) {
    if (!memberPages.includes(page)) link.href = '/login?next=' + encodeURIComponent(here());
  }
  const email = document.querySelector('[data-header-email]');
  if (email) email.textContent = user?.email || '';
  const admin = document.querySelector('[data-admin-link]');
  if (admin) admin.hidden = true;
  if (user && client && admin) client.rpc('is_seoul_event_admin').then(({ data }) => { if (currentUser?.id === user.id) admin.hidden = data !== true; });
}

// After sign-in, load the member state once: header name/avatar and the first-voyage gate.
let memberRequest;
async function loadMember(user) {
  const epoch = user.id;
  memberRequest = fetch('/api/daylog/member', { headers: { Authorization: 'Bearer ' + courseAccessToken }, cache: 'no-store' })
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const member = await memberRequest;
  if (!member || currentUser?.id !== epoch) return;
  const name = document.querySelector('[data-header-name]');
  if (name) name.textContent = displayBrandName(member.nickname);
  const avatar = document.querySelector('[data-header-avatar]');
  if (avatar) {
    avatar.textContent = displayBrandName(member.nickname).slice(0, 1);
    if (member.avatar) fetch(`/api/daylog/community/avatars/${member.profileId}/${member.avatar}.webp`, { headers: { Authorization: 'Bearer ' + courseAccessToken } })
      .then(response => response.ok ? response.blob() : null).then(blob => { if (blob && avatar.isConnected) avatar.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="">`; }).catch(() => {});
  }
  // New members finish consent and the first-voyage setup before using member features.
  const exempt = ['welcome','login','signup','forgot','reset','verify-email','confirmed','auth-error','document','design-review'];
  if (!member.onboarded && page && !exempt.includes(page)) location.replace('/welcome?next=' + encodeURIComponent(here()));
}
window.daylogAuth.member = () => memberRequest;

function bindHeader() {
  const button = $('profileMenuButton'), menu = $('profileMenu');
  if (button && menu) {
    const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };
    button.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('[role=menuitem]')?.focus();
    });
    menu.addEventListener('keydown', event => {
      const items = [...menu.querySelectorAll('[role=menuitem]:not([hidden])')];
      const index = items.indexOf(document.activeElement);
      if (event.key === 'Escape') { close(); button.focus(); }
      if (event.key === 'ArrowDown') { event.preventDefault(); items[(index + 1) % items.length].focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); items[(index - 1 + items.length) % items.length].focus(); }
    });
    document.addEventListener('click', event => { if (!menu.hidden && !event.target.closest('.profile-menu')) close(); });
  }
  for (const control of document.querySelectorAll('[data-signout]')) control.addEventListener('click', async () => {
    control.disabled = true;
    try { await client?.auth.signOut(); } finally { control.disabled = false; }
    if (['saved','settings','welcome','operations','shipyard','collection','profile-settings','inbox','create','voyage'].includes(page)) location.assign('/');
  });
}

async function init() {
  const params = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.slice(1));
  const errorCode = params.get('error_code') || hash.get('error_code');
  if (errorCode || ((params.get('error') || hash.get('error')) && page !== 'auth-error')) {
    location.replace('/auth/error?reason=' + (/expired/.test(errorCode || '') ? 'expired' : errorCode ? 'failed' : 'oauth'));
    return;
  }
  const emailCode = location.pathname === '/' && !$('authModal') && params.has('code');
  try {
    const response = await fetch('/api/auth/config', { cache: 'no-store' });
    config = await response.json();
    if (!response.ok) throw new Error(config.error);
    client = createAuthClient(config, emailCode);
    if (emailCode) {
      const flowId = params.get('sb_flow_id');
      const { data, error } = await client.auth.exchangeCodeForSession(params.get('code'), flowId ? { flowId } : undefined);
      const target = error || !data.session ? '/auth/error?reason=failed'
        : data.redirectType === 'recovery' ? '/reset-password' : '/auth/confirmed';
      location.replace(target);
      return;
    }
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true;
        if (!$('authModal') && page !== 'reset') { location.replace('/reset-password'); return; }
        legacy?.recover();
      }
      if (event === 'SIGNED_OUT') recovering = false;
      courseAccessToken = session?.access_token || null;
      const changed = (session?.user?.id || null) !== (currentUser?.id || null);
      currentUser = session?.user || null;
      renderHeader(currentUser);
      legacy?.render(currentUser);
      if (changed && currentUser) void loadMember(currentUser);
      window.dispatchEvent(new CustomEvent('duck-auth-changed', { detail: { userId: currentUser?.id || null } }));
    });
  } catch (error) {
    if (emailCode) {
      location.replace('/auth/error?reason=failed');
      return;
    }
    courseAccessToken = null;
    renderHeader(null);
    legacy?.render(null);
    legacy?.message(readableError(error));
    window.dispatchEvent(new CustomEvent('duck-auth-changed', { detail: { userId: null } }));
  }
  if (memberPages.includes(page)) mountMemberPage(page, { client, config, nextPath, startOAuth });
}

// Legacy modal (calendar.html, culture-calendar.html). Unchanged behaviour, guarded so DAYLOG pages work without it.
const legacy = $('authModal') && (() => {
  const modal = $('authModal'), message = $('authMessage');
  let mode = 'login';
  const open = () => { if (modal instanceof HTMLDialogElement) { if (!modal.open) modal.showModal(); } else modal.classList.add('active'); };
  const show = (text, success = false) => { message.textContent = text; message.classList.toggle('success', success); };
  const setMode = next => {
    mode = next;
    $('authTitle').textContent = next === 'signup' ? '회원가입' : '로그인';
    $('authSubmit').textContent = next === 'signup' ? '회원가입' : '로그인';
    $('authPassword').autocomplete = next === 'signup' ? 'new-password' : 'current-password';
    $('resetPassword').hidden = next === 'signup';
    for (const button of document.querySelectorAll('[data-auth-mode]')) button.classList.toggle('active', button.dataset.authMode === next);
    show('');
  };
  $('authButton')?.addEventListener('click', () => { open(); if (!client) show('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.'); });
  for (const button of document.querySelectorAll('[data-auth-mode]')) button.addEventListener('click', () => setMode(button.dataset.authMode));
  $('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!client) return show('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
    const email = $('authEmail').value.trim(), password = $('authPassword').value, button = $('authSubmit');
    button.disabled = true;
    show('처리 중입니다.');
    try {
      const result = mode === 'signup'
        ? await client.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/' } })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      $('authPassword').value = '';
      show(mode === 'signup' && !result.data.session ? '가입 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해주세요.' : mode === 'signup' ? '가입과 로그인이 완료되었습니다.' : '로그인되었습니다.', true);
    } catch (error) { show(readableError(error)); }
    finally { button.disabled = false; }
  });
  $('resetPassword').addEventListener('click', async () => {
    if (!client) return show('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
    if (!$('authEmail').checkValidity()) return show('이메일을 먼저 입력해주세요.');
    const { error } = await client.auth.resetPasswordForEmail($('authEmail').value.trim(), { redirectTo: location.origin + '/' });
    show(error ? readableError(error) : '비밀번호 변경 메일을 보냈습니다. 메일함을 확인해주세요.', !error);
  });
  for (const button of document.querySelectorAll('#authModal [data-provider]')) {
    // Only providers enabled in Supabase are shown; the list comes from /api/auth/config.
    button.hidden = true;
    button.addEventListener('click', async () => {
      if (!client) return show('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
      const provider = button.dataset.provider === 'naver' ? config.naverProvider : button.dataset.provider;
      button.disabled = true;
      show('로그인 페이지로 이동 중입니다.');
      try { await startOAuth(client, provider); }
      catch (error) { button.disabled = false; show(readableError(error)); }
    });
  }
  $('recoveryForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!client) return;
    const { error } = await client.auth.updateUser({ password: $('newPassword').value });
    if (error) return show(readableError(error));
    recovering = false;
    $('newPassword').value = '';
    render((await client.auth.getUser()).data.user);
    show('비밀번호가 변경되었습니다.', true);
  });
  $('signOut').addEventListener('click', async () => {
    if (!client) return;
    const { error } = await client.auth.signOut();
    show(error ? readableError(error) : '로그아웃되었습니다.', !error);
  });
  window.addEventListener('pageshow', () => { for (const button of document.querySelectorAll('[data-provider]')) button.disabled = false; });
  function render(user) {
    for (const button of document.querySelectorAll('#authModal [data-provider]')) button.hidden = !(config?.providers || []).includes(button.dataset.provider);
    $('adminPageLink').hidden = true;
    if (user && client) client.rpc('is_seoul_event_admin').then(({ data, error }) => { if (currentUser?.id === user.id && !error && data === true) $('adminPageLink').hidden = false; });
    if ($('authButton')) $('authButton').textContent = user ? '내 계정' : '로그인';
    $('authSignedOut').hidden = Boolean(user) || recovering;
    $('authSignedIn').hidden = !user || recovering;
    $('authRecovery').hidden = !recovering;
    if (user) {
      $('authTitle').textContent = recovering ? '비밀번호 변경' : '내 계정';
      $('authUserLabel').textContent = user.email || user.user_metadata?.name || '로그인되었습니다.';
    } else if (!recovering) $('authTitle').textContent = mode === 'signup' ? '회원가입' : '로그인';
  }
  return { render, message: show, recover: () => { open(); $('authTitle').textContent = '비밀번호 변경'; } };
})();

bindHeader();
init();
