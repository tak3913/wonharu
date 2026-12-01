import { createAuthClient, startOAuth } from './auth-client.js';

const $ = id => document.getElementById(id);
const modal = $('authModal');
const message = $('authMessage');
let client;
let mode = 'login';
let naverProvider = 'custom:naver';
let recovering = false;
let currentUserId = null;
let courseAccessToken;
window.daylogAuth = { token: () => courseAccessToken };

function openAuth() {
  if (modal instanceof HTMLDialogElement) {
    if (!modal.open) modal.showModal();
  } else modal.classList.add('active');
}

function showMessage(text, success = false) {
  message.textContent = text;
  message.classList.toggle('success', success);
}

function readableError(error) {
  const code = error?.code;
  if (code === 'invalid_credentials') return '이메일 또는 비밀번호를 확인해주세요.';
  if (code === 'email_not_confirmed') return '이메일 인증을 마친 뒤 로그인해주세요.';
  if (code === 'user_already_exists' || code === 'email_exists') return '이미 가입된 이메일입니다. 로그인해주세요.';
  if (code === 'weak_password') return '더 안전한 비밀번호를 입력해주세요.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.';
  // 영어 원문 오류는 사용자에게 보이지 않고 콘솔에만 남긴다. 한국어 안내 오류는 그대로 보여준다.
  if (/[가-힣]/.test(error?.message || '')) return error.message;
  if (error) console.warn('[auth]', error);
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.';
}

function setMode(next) {
  mode = next;
  $('authTitle').textContent = next === 'signup' ? '회원가입' : '로그인';
  $('authSubmit').textContent = next === 'signup' ? '회원가입' : '로그인';
  $('authPassword').autocomplete = next === 'signup' ? 'new-password' : 'current-password';
  $('resetPassword').hidden = next === 'signup';
  for (const button of document.querySelectorAll('[data-auth-mode]')) button.classList.toggle('active', button.dataset.authMode === next);
  showMessage('');
}

function renderUser(user) {
  currentUserId = user?.id || null;
  $('adminPageLink').hidden = true;
  if (user && client) setTimeout(async () => {
    const id = user.id;
    const { data, error } = await client.rpc('is_seoul_event_admin');
    if (currentUserId === id && !error && data === true) $('adminPageLink').hidden = false;
  }, 0);
  $('authButton').textContent = user ? '내 계정' : '로그인';
  $('authSignedOut').hidden = Boolean(user) || recovering;
  $('authSignedIn').hidden = !user || recovering;
  $('authRecovery').hidden = !recovering;
  if (user) {
    $('authTitle').textContent = recovering ? '비밀번호 변경' : '내 계정';
    $('authUserLabel').textContent = user.email || user.user_metadata?.name || '로그인되었습니다.';
  } else if (!recovering) $('authTitle').textContent = mode === 'signup' ? '회원가입' : '로그인';
  window.dispatchEvent(new CustomEvent('duck-auth-changed', { detail: { userId: user?.id || null } }));
}

async function init() {
  try {
    const params = new URLSearchParams(location.search);
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) {
      openAuth();
      showMessage(`간편 로그인에 실패했습니다: ${oauthError}`);
      history.replaceState({}, '', location.pathname);
    }
    const response = await fetch('/api/auth/config', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error);
    naverProvider = config.naverProvider;
    client = createAuthClient(config);
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recovering = true;
        openAuth();
        $('authTitle').textContent = '비밀번호 변경';
      }
      if (event === 'SIGNED_OUT') recovering = false;
      courseAccessToken = session?.access_token || null;
      renderUser(session?.user);
    });
  } catch (error) {
    courseAccessToken = null;
    renderUser(null);
    showMessage(readableError(error));
  }
}

$('authButton').addEventListener('click', () => {
  openAuth();
  if (!client) showMessage('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
});

for (const button of document.querySelectorAll('[data-auth-mode]')) {
  button.addEventListener('click', () => setMode(button.dataset.authMode));
}

$('authForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!client) return showMessage('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  const button = $('authSubmit');
  button.disabled = true;
  showMessage('처리 중입니다.');
  try {
    const result = mode === 'signup'
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/' } })
      : await client.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    $('authPassword').value = '';
    if (mode === 'signup' && !result.data.session) {
      showMessage('가입 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해주세요.', true);
    } else {
      showMessage(mode === 'signup' ? '가입과 로그인이 완료되었습니다.' : '로그인되었습니다.', true);
    }
  } catch (error) { showMessage(readableError(error)); }
  finally { button.disabled = false; }
});

$('resetPassword').addEventListener('click', async () => {
  if (!client) return showMessage('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
  const email = $('authEmail').value.trim();
  if (!$('authEmail').checkValidity()) return showMessage('이메일을 먼저 입력해주세요.');
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' });
  showMessage(error ? readableError(error) : '비밀번호 변경 메일을 보냈습니다. 메일함을 확인해주세요.', !error);
});

for (const button of document.querySelectorAll('[data-provider]')) {
  button.addEventListener('click', async () => {
    if (!client) return showMessage('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
    const provider = button.dataset.provider === 'naver' ? naverProvider : button.dataset.provider;
    button.disabled = true;
    showMessage('로그인 페이지로 이동 중입니다.');
    try { await startOAuth(client, provider); }
    catch (error) { button.disabled = false; showMessage(readableError(error)); }
  });
}

$('recoveryForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!client) return showMessage('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.');
  const { error } = await client.auth.updateUser({ password: $('newPassword').value });
  if (error) return showMessage(readableError(error));
  recovering = false;
  $('newPassword').value = '';
  renderUser((await client.auth.getUser()).data.user);
  showMessage('비밀번호가 변경되었습니다.', true);
});

$('signOut').addEventListener('click', async () => {
  if (!client) return;
  const { error } = await client.auth.signOut();
  showMessage(error ? readableError(error) : '로그아웃되었습니다.', !error);
});

window.addEventListener('pageshow', () => { for (const button of document.querySelectorAll('[data-provider]')) button.disabled = false; });

init();
