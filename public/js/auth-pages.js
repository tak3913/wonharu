import { setSessionScope, safeReturnPath } from './auth-client.js';
import { boatImage } from './daylog/voyage-map.js';

// Behaviour for the server-rendered member screens in lib/daylog-auth-views.js.
const qs = (selector, root = document) => root.querySelector(selector);
const qsa = (selector, root = document) => [...root.querySelectorAll(selector)];
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const PENDING_EMAIL = 'daylog:pending-email';
const themes = [['date', '데이트'], ['solo', '혼놀'], ['friends', '친구'], ['fandom', '덕질'], ['dog', '반려견'], ['family', '가족']];
const providers = { google: 'Google', kakao: '카카오', naver: '네이버' };
const noticeNames = { follow: '새 팔로워', course_like: '내 코스 좋아요', course_full: '내 코스 완주', journal_like: '일지 좋아요', comment: '일지 댓글', achievement: '업적 획득', item: '배 아이템 획득', stamp: '지역 스탬프 획득' };

// 원하루 화면(body[data-brand=wonharu])은 배 단계 없이 닉네임만 정하고, 끝나면 원하루로 돌아간다.
const wonharu = () => document.body?.dataset.brand === 'wonharu';
export function readableError(error) {
  const text = String(error?.message || error || '');
  const code = error?.code || '';
  if (code === 'email_not_confirmed' || /Email not confirmed/i.test(text)) return '이메일 인증이 아직 완료되지 않았어요. 메일함의 인증 링크를 눌러주세요.';
  if (code === 'invalid_credentials' || /Invalid login credentials/i.test(text)) return '이메일 또는 비밀번호가 올바르지 않아요.';
  if (code === 'user_already_exists' || /already registered/i.test(text)) return '이미 가입된 이메일이에요. 로그인하거나 비밀번호를 찾아주세요.';
  if (code === 'weak_password' || /Password should/i.test(text)) return '비밀번호가 너무 약해요. 8자 이상, 영문과 숫자를 함께 사용해주세요.';
  if (code === 'same_password' || /should be different/i.test(text)) return '이전과 다른 비밀번호를 입력해주세요.';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || /rate limit|security purposes/i.test(text)) return '요청이 많아요. 잠시 후 다시 시도해주세요.';
  if (/provider is not enabled|Unsupported provider/i.test(text)) return '이 간편 로그인은 아직 연결되지 않았어요.';
  if (/Failed to fetch|NetworkError|Load failed|네트워크/i.test(text)) return '네트워크에 연결하지 못했어요. 연결을 확인한 뒤 다시 시도해주세요.';
  return /[가-힣]/.test(text) ? text : '요청을 처리하지 못했어요. 잠시 후 다시 시도해주세요.';
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try { response = await fetch('/api/daylog' + path, { method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('네트워크에 연결하지 못했어요. 연결을 확인한 뒤 다시 시도해주세요.'); }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || '요청을 처리하지 못했어요.'), { status: response.status, reauth: result.reauth === true });
  return result;
}

function statusFor(root) {
  const node = qs('[data-auth-status]', root);
  return (text, tone = 'error') => { if (!node) return; node.textContent = text; node.dataset.tone = text ? tone : ''; };
}
function fieldError(input, text) {
  const node = document.getElementById(input.id + '-error');
  input.setAttribute('aria-invalid', text ? 'true' : 'false');
  if (node) {
    node.textContent = text || '';
    node.hidden = !text;
    const described = new Set((input.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    if (text) described.add(node.id); else described.delete(node.id);
    if (described.size) input.setAttribute('aria-describedby', [...described].join(' ')); else input.removeAttribute('aria-describedby');
  }
  return !text;
}
const emailError = input => !input.value.trim() ? '이메일을 입력해주세요.' : !input.checkValidity() ? '이메일 형식을 확인해주세요.' : '';
const passwordError = value => value.length < 8 ? '비밀번호는 8자 이상이어야 해요.' : !(/[A-Za-z]/.test(value) && /\d/.test(value)) ? '영문과 숫자를 함께 사용해주세요.' : '';
function busy(button, on, text) {
  if (!button) return;
  if (on) { button.dataset.label = button.textContent; button.textContent = text; }
  else if (button.dataset.label) button.textContent = button.dataset.label;
  button.disabled = on;
  button.setAttribute('aria-busy', String(on));
}
function bindPasswordToggles(root = document) {
  for (const toggle of qsa('[data-toggle-password]', root)) toggle.addEventListener('click', () => {
    const input = document.getElementById(toggle.dataset.togglePassword);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    toggle.textContent = show ? '숨기기' : '표시';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 표시');
  });
}
function bindConsents(root) {
  const all = qs('[data-consent-all]', root), items = qsa('[data-consent]', root);
  if (!all) return;
  const sync = () => { const count = items.filter(item => item.checked).length; all.checked = count === items.length; all.indeterminate = count > 0 && count < items.length; };
  all.addEventListener('change', () => { for (const item of items) item.checked = all.checked; sync(); });
  for (const item of items) item.addEventListener('change', sync);
  sync();
  return sync;
}
const googleMark = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>';
function bindSocial(root, ctx, verb) {
  const block = qs('[data-social]', root), list = qs('[data-social-list]', root);
  const enabled = (ctx.config?.providers || []).filter(id => providers[id]);
  if (!block || !list || !ctx.client || !enabled.length) return;
  list.innerHTML = enabled.map(id => `<button class="social-button ${id}" type="button" data-oauth="${id}">${id === 'google' ? googleMark : ''}<span>${providers[id]}로 ${verb}</span></button>`).join('');
  block.hidden = false;
  const status = statusFor(root);
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-oauth]');
    if (!button) return;
    busy(button, true, '이동 중…');
    status('간편 로그인 화면으로 이동하고 있어요.', 'info');
    const id = button.dataset.oauth;
    // Social sign-in always continues to /welcome for new members (the onboarding gate checks on return).
    setSessionScope(qs('#login-remember')?.checked ?? true);
    try { await ctx.startOAuth(ctx.client, id === 'naver' ? ctx.config.naverProvider : id, window, ctx.nextPath()); }
    catch (error) { busy(button, false); status(readableError(error)); }
  });
  window.addEventListener('pageshow', () => { for (const button of qsa('[data-oauth]', list)) busy(button, false); });
}
function keepNext(ctx) {
  const next = ctx.nextPath();
  if (next === '/') return;
  for (const link of qsa('[data-keep-next]')) link.href = link.pathname + '?next=' + encodeURIComponent(next);
}
async function currentSession(ctx) {
  if (!ctx.client) return null;
  const { data } = await ctx.client.auth.getSession();
  return data.session;
}

// Login ----------------------------------------------------------------------------------------------------
async function login(ctx) {
  const form = qs('#login-form'), status = statusFor(document), email = qs('#login-email'), password = qs('#login-password');
  const reasons = { required: '로그인이 필요한 기능이에요. 로그인하면 보던 화면으로 돌아가요.', expired: '로그인 시간이 만료되었어요. 다시 로그인해주세요.',
    signedout: '로그아웃되었어요.', reset: '비밀번호를 변경했어요. 새 비밀번호로 로그인해주세요.', deleted: '계정이 삭제되었어요.' };
  const reason = new URLSearchParams(location.search).get('reason');
  if (reasons[reason]) { const node = qs('[data-auth-reason]'); node.textContent = reasons[reason]; node.hidden = false; }
  keepNext(ctx);
  bindPasswordToggles();
  bindSocial(document, ctx, '계속하기');
  if (await currentSession(ctx)) { location.replace(ctx.nextPath()); return; }
  if (!ctx.client) status('로그인 기능을 불러오지 못했어요. 잠시 후 새로고침해주세요.');
  const resend = qs('[data-resend]');
  resend.addEventListener('click', async () => {
    busy(resend, true, '보내는 중…');
    const { error } = await ctx.client.auth.resend({ type: 'signup', email: email.value.trim(), options: { emailRedirectTo: location.origin + '/' } });
    busy(resend, false);
    status(error ? readableError(error) : '인증 메일을 다시 보냈어요. 메일함을 확인해주세요.', error ? 'error' : 'success');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const ok = [fieldError(email, emailError(email)), fieldError(password, password.value ? '' : '비밀번호를 입력해주세요.')].every(Boolean);
    if (!ok) { qs('[aria-invalid=true]', form).focus(); return; }
    if (!ctx.client) return status('로그인 기능을 불러오지 못했어요. 잠시 후 새로고침해주세요.');
    const submit = qs('[data-submit]', form);
    busy(submit, true, '로그인 중…');
    resend.hidden = true;
    status('');
    // The storage scope must be chosen before the session is written.
    setSessionScope(qs('#login-remember').checked);
    try {
      const { error } = await ctx.client.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
      if (error) throw error;
      status('로그인되었어요. 이동하고 있어요.', 'success');
      location.replace(ctx.nextPath());
    } catch (error) {
      busy(submit, false);
      password.value = '';
      status(readableError(error));
      if (error?.code === 'email_not_confirmed' || /not confirmed/i.test(error?.message)) resend.hidden = false;
      else password.focus();
    }
  });
}

// Signup ---------------------------------------------------------------------------------------------------
async function signup(ctx) {
  const form = qs('#signup-form'), status = statusFor(document);
  const email = qs('#signup-email'), password = qs('#signup-password'), confirm = qs('#signup-confirm'), nickname = qs('#signup-nickname');
  keepNext(ctx);
  bindPasswordToggles();
  bindConsents(form);
  bindSocial(document, ctx, '시작하기');
  if (await currentSession(ctx)) { location.replace('/welcome'); return; }
  let nicknameCheck = 0;
  nickname.addEventListener('blur', async () => {
    const value = nickname.value.trim(), check = ++nicknameCheck;
    if (value.length < 2) return;
    try {
      const { available } = await api('/member/nickname?name=' + encodeURIComponent(value));
      if (check === nicknameCheck) fieldError(nickname, available ? '' : '이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해주세요.');
    } catch { /* Checked again when the profile is created. */ }
  });
  password.addEventListener('input', () => { if (password.getAttribute('aria-invalid') === 'true') fieldError(password, passwordError(password.value)); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const terms = form.elements.terms.checked, privacy = form.elements.privacy.checked;
    const checks = [
      fieldError(email, emailError(email)),
      fieldError(password, passwordError(password.value)),
      fieldError(confirm, confirm.value !== password.value ? '비밀번호가 일치하지 않아요.' : ''),
      fieldError(nickname, nickname.value.trim().length < 2 || nickname.value.trim().length > 20 ? '닉네임은 2~20자로 입력해주세요.' : ''),
    ];
    if (!checks.every(Boolean)) { qs('[aria-invalid=true]', form).focus(); return; }
    if (!terms || !privacy) { status('필수 약관에 동의해주세요.'); form.elements.terms.focus(); return; }
    if (!ctx.client) return status('회원가입 기능을 불러오지 못했어요. 잠시 후 새로고침해주세요.');
    const submit = qs('[data-submit]', form);
    busy(submit, true, '가입 중…');
    status('');
    try {
      const { available } = await api('/member/nickname?name=' + encodeURIComponent(nickname.value.trim()));
      if (!available) { busy(submit, false); fieldError(nickname, '이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해주세요.'); nickname.focus(); return; }
      // The confirmation link may open in a new tab, so the PKCE verifier must live in localStorage.
      setSessionScope(true);
      const { data, error } = await ctx.client.auth.signUp({ email: email.value.trim(), password: password.value, options: {
        emailRedirectTo: location.origin + '/',
        data: { nickname: nickname.value.trim(), consent_terms: true, consent_privacy: true, marketing: form.elements.marketing.checked },
      } });
      if (error) throw error;
      try { sessionStorage.setItem(PENDING_EMAIL, email.value.trim()); } catch { /* optional */ }
      location.assign(data.session ? '/welcome' : '/auth/verify-email');
    } catch (error) { busy(submit, false); status(readableError(error)); }
  });
}

function verifyEmail(ctx) {
  const status = statusFor(document);
  let email = '';
  try { email = sessionStorage.getItem(PENDING_EMAIL) || ''; } catch { /* optional */ }
  if (email) qs('[data-verify-email]').textContent = email;
  const resend = qs('[data-resend-signup]');
  resend.hidden = !email;
  resend.addEventListener('click', async () => {
    if (!ctx.client) return status('잠시 후 다시 시도해주세요.');
    busy(resend, true, '보내는 중…');
    const { error } = await ctx.client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + '/' } });
    busy(resend, false);
    status(error ? readableError(error) : '인증 메일을 다시 보냈어요.', error ? 'error' : 'success');
  });
}

// Password recovery ----------------------------------------------------------------------------------------
function forgot(ctx) {
  const form = qs('#forgot-form'), email = qs('#forgot-email'), status = statusFor(document);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!fieldError(email, emailError(email))) return email.focus();
    if (!ctx.client) return status('잠시 후 다시 시도해주세요.');
    const submit = qs('[data-submit]', form);
    busy(submit, true, '보내는 중…');
    setSessionScope(true);
    // The link returns to the site root (an allow-listed redirect); auth.js forwards a recovery session to /reset-password.
    const { error } = await ctx.client.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + '/' });
    busy(submit, false);
    // The same message whether or not the address is registered.
    status(error ? readableError(error) : '입력한 이메일이 가입되어 있다면 재설정 링크를 보냈어요. 메일함을 확인해주세요.', error ? 'error' : 'success');
  });
}

async function reset(ctx) {
  bindPasswordToggles();
  const session = await currentSession(ctx);
  const user = session?.user;
  const recent = user?.recovery_sent_at && Date.now() - Date.parse(user.recovery_sent_at) < 3600_000;
  qs('[data-reset-checking]').hidden = true;
  if (!session || !recent) { qs('[data-reset-expired]').hidden = false; return; }
  qs('[data-reset-ready]').hidden = false;
  const form = qs('#reset-form'), password = qs('#reset-password'), confirm = qs('#reset-confirm'), status = statusFor(document);
  password.focus();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const ok = [fieldError(password, passwordError(password.value)), fieldError(confirm, confirm.value !== password.value ? '비밀번호가 일치하지 않아요.' : '')].every(Boolean);
    if (!ok) return qs('[aria-invalid=true]', form).focus();
    const submit = qs('[data-submit]', form);
    busy(submit, true, '변경 중…');
    const { error } = await ctx.client.auth.updateUser({ password: password.value });
    if (error) { busy(submit, false); return status(readableError(error)); }
    status('비밀번호를 변경했어요. 마이로그로 이동해요.', 'success');
    setTimeout(() => location.replace(wonharu() ? '/library' : '/my-log'), 900);
  });
}

// First-voyage onboarding ---------------------------------------------------------------------------------
async function welcome(ctx) {
  const form = qs('#welcome-form'), loading = qs('[data-welcome-loading]'), status = statusFor(document);
  const session = await currentSession(ctx);
  if (!session) { location.replace('/login?reason=required&next=' + encodeURIComponent('/welcome' + location.search)); return; }
  const token = session.access_token;
  let member;
  try { member = await api('/member', { token }); }
  catch (error) { loading.textContent = readableError(error); return; }
  const next = ctx.nextPath();
  const destination = next === '/' && !wonharu() ? '/discover' : next;
  if (member.onboarded) { location.replace(destination); return; }
  const meta = session.user.user_metadata || {};
  let regions = [];
  try { regions = (await api('/options')).regions.filter(item => item.type === 'district'); } catch { /* Regions are optional. */ }
  qs('[data-interest-list]').innerHTML = themes.map(([id, name]) => `<label class="chip-check"><input type="checkbox" name="interests" value="${id}"><span>${name}</span></label>`).join('');
  qs('[data-region-list]').innerHTML = regions.length ? regions.map(item => `<label class="chip-check"><input type="checkbox" name="regions" value="${escape(item.id)}"><span>${escape(item.name)}</span></label>`).join('')
    : '<p class="field-hint">지역 목록을 불러오지 못했어요. 나중에 계정 설정에서 고를 수 있어요.</p>';
  const nickname = qs('#welcome-nickname'), boatName = qs('#welcome-boat-name');
  nickname.value = meta.nickname || member.nickname || '';
  const syncConsent = bindConsents(qs('[data-step="0"]'));
  // Email sign-ups already agreed on the signup form; social sign-ups agree here.
  const agreed = meta.consent_terms === true && meta.consent_privacy === true;
  if (agreed) { form.elements.terms.checked = form.elements.privacy.checked = true; form.elements.marketing.checked = meta.marketing === true; syncConsent(); }
  let step = agreed ? 1 : 0;
  const preview = () => { if (wonharu()) return; const design = form.elements.design.value; qs('[data-boat-preview]').innerHTML = boatImage(design, { preset: design === 'white' ? 'cloud' : 'ocean' }); };
  form.addEventListener('change', event => {
    if (event.target.name === 'design') preview();
    if (event.target.name === 'regions') {
      const chosen = qsa('input[name=regions]:checked', form);
      for (const box of qsa('input[name=regions]', form)) box.disabled = !box.checked && chosen.length >= 5;
    }
  });
  const values = name => qsa(`input[name=${name}]:checked`, form).map(input => input.value);
  const show = () => {
    for (const panel of qsa('[data-step]', form)) panel.hidden = Number(panel.dataset.step) !== step;
    for (const dot of qsa('[data-step-dot]', form)) {
      const index = Number(dot.dataset.stepDot);
      dot.classList.toggle('done', index < step);
      if (index === step) dot.setAttribute('aria-current', 'step'); else dot.removeAttribute('aria-current');
    }
    qs('[data-welcome-back]').hidden = step === 0 || (agreed && step === 1);
    qs('[data-welcome-skip]').hidden = step !== 2;
    qs('[data-welcome-next]').hidden = step === 3;
    qs('[data-submit]', form).hidden = step !== 3;
    if (step === 3) {
      const themeNames = values('interests').map(id => themes.find(item => item[0] === id)[1]);
      const regionNames = values('regions').map(id => regions.find(item => item.id === id)?.name).filter(Boolean);
      qs('[data-welcome-summary]').innerHTML = wonharu() ? `<dl><dt>닉네임</dt><dd>${escape(nickname.value.trim())}</dd>
        <dt>관심사</dt><dd>${themeNames.length ? escape(themeNames.join(', ')) : '아직 고르지 않았어요'}</dd><dt>자주 가는 지역</dt><dd>${regionNames.length ? escape(regionNames.join(', ')) : '서울 전체'}</dd></dl>
        <p>시작하기를 누르면 사람들의 하루를 구경하러 가요.</p>` : `<div class="welcome-boat-preview small">${boatImage(form.elements.design.value, { preset: form.elements.design.value === 'white' ? 'cloud' : 'ocean' })}</div>
        <dl><dt>선장</dt><dd>${escape(nickname.value.trim())}</dd><dt>배 이름</dt><dd>${escape(boatName.value.trim())}</dd>
        <dt>관심사</dt><dd>${themeNames.length ? escape(themeNames.join(', ')) : '아직 고르지 않았어요'}</dd><dt>선호 지역</dt><dd>${regionNames.length ? escape(regionNames.join(', ')) : '서울 전체'}</dd></dl>
        <p>첫 출항하기를 누르면 코스 탐험에서 오늘의 항로를 골라요.</p>`;
    }
    status('');
    qs('[data-step]:not([hidden]) h1, [data-step]:not([hidden]) h2', form)?.focus?.();
  };
  const validate = () => {
    if (step === 0 && !(form.elements.terms.checked && form.elements.privacy.checked)) { status('필수 약관에 동의해주세요.'); return false; }
    if (step === 1) {
      const ok = [fieldError(nickname, nickname.value.trim().length < 2 || nickname.value.trim().length > 20 ? '닉네임은 2~20자로 입력해주세요.' : ''),
        fieldError(boatName, !boatName.value.trim() ? '배 이름을 입력해주세요.' : '')].every(Boolean);
      if (!ok) { qs('[aria-invalid=true]', form).focus(); return false; }
    }
    return true;
  };
  qs('[data-welcome-next]').addEventListener('click', async () => {
    if (!validate()) return;
    if (step === 1) {
      const button = qs('[data-welcome-next]');
      busy(button, true, '확인 중…');
      try {
        const { available } = await api('/member/nickname?name=' + encodeURIComponent(nickname.value.trim()), { token });
        // A nickname the member already owns is reported as available by the server.
        if (!available) { fieldError(nickname, '이미 사용 중인 닉네임이에요. 다른 닉네임을 입력해주세요.'); nickname.focus(); return; }
      } catch { /* Checked again on save. */ }
      finally { busy(button, false); }
    }
    step++; show();
  });
  qs('[data-welcome-skip]').addEventListener('click', () => {
    for (const box of qsa('input[name=interests], input[name=regions]', form)) { box.checked = false; box.disabled = false; }
    step = 3; show();
  });
  qs('[data-welcome-back]').addEventListener('click', () => { step = Math.max(agreed ? 1 : 0, step - 1); show(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = qs('[data-submit]', form);
    busy(submit, true, wonharu() ? '준비 중…' : '출항 준비 중…');
    try {
      await api('/member/onboarding', { method: 'PUT', token, body: {
        terms: form.elements.terms.checked, privacy: form.elements.privacy.checked, marketing: form.elements.marketing.checked,
        nickname: nickname.value.trim(), boatName: boatName.value.trim(), design: form.elements.design.value,
        interests: values('interests'), regions: values('regions'),
      } });
      location.replace(destination);
    } catch (error) {
      busy(submit, false);
      status(error.message);
      if (error.status === 409) { step = 1; show(); fieldError(nickname, error.message); nickname.focus(); }
    }
  });
  for (const input of [nickname, boatName]) input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); qs('[data-welcome-next]').click(); } });
  preview();
  loading.hidden = true;
  form.hidden = false;
  show();
}

// Account settings -----------------------------------------------------------------------------------------
const faq = [
  ['코스와 항해 기록은 누가 볼 수 있나요?', '공개로 설정한 코스와 항해일지만 다른 탐험가에게 보여요. 프로필 공개 여부는 프로필 편집에서 바꿀 수 있어요.'],
  ['비밀번호를 잊어버렸어요.', '로그인 화면의 비밀번호 찾기에서 가입한 이메일로 재설정 링크를 받을 수 있어요.'],
  ['나의 배는 어떻게 꾸미나요?', '항해를 완주하고 업적을 달성하면 아이템을 얻고, 나의 배(조선소)에서 장착할 수 있어요.'],
  ['계정을 삭제하면 어떻게 되나요?', '프로필, 항해 기록과 사진, 항해일지, 댓글과 보상이 즉시 삭제되고 되돌릴 수 없어요.'],
];
const wonharuFaq = [
  ['내 하루는 누가 볼 수 있나요?', '홈에 공개로 저장한 하루만 다른 사람이 볼 수 있어요. 비공개 하루는 나만 봐요.'],
  ['비밀번호를 잊어버렸어요.', '로그인 화면의 비밀번호 찾기에서 가입한 이메일로 재설정 링크를 받을 수 있어요.'],
  ['다른 사람의 하루를 따라 하면 무엇이 복사되나요?', '시간·장소·이동 정보만 내 비공개 일정으로 복사돼요. 사진·영상과 한줄평은 복사되지 않아요.'],
  ['계정을 삭제하면 어떻게 되나요?', '내가 그린 하루와 사진·영상, 좋아요·보관함, 프로필이 즉시 삭제되고 되돌릴 수 없어요.'],
];
async function settings(ctx) {
  const body = qs('[data-settings-body]'), status = statusFor(document);
  const session = await currentSession(ctx);
  if (!session) { location.replace('/login?reason=required&next=/settings'); return; }
  const token = () => window.daylogAuth?.token() || session.access_token;
  const user = (await ctx.client.auth.getUser()).data.user || session.user;
  const [member, inbox, blocks, notices, options] = await Promise.all([
    api('/member', { token: token() }).catch(() => null), api('/community/notifications', { token: token() }).catch(() => null),
    api('/community/blocks', { token: token() }).catch(() => null), api('/notices').catch(() => null), api('/options').catch(() => null)]);
  const identities = (user.identities || []).map(item => item.provider);
  const hasPassword = identities.includes('email');
  const districts = options?.regions?.filter(item => item.type === 'district') || [];
  let blockList = blocks || [];
  const section = (id, title, content) => `<section class="settings-section" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}</h2>${content}</section>`;
  const card = (title, content, extra = '') => `<div class="settings-card"${extra}><h3>${title}</h3>${content}</div>`;
  const unavailable = '<p class="field-hint">정보를 불러오지 못했어요. 새로고침해주세요.</p>';
  const renderBlocks = () => blockList.length ? `<ul class="settings-list">${blockList.map(item => `<li><span>${escape(item.nickname)}</span><button class="button secondary small" type="button" data-unblock="${escape(item.id)}">차단 해제</button></li>`).join('')}</ul>`
    : '<p class="field-hint">차단한 탐험가가 없어요.</p>';
  const brand = wonharu();
  body.innerHTML = [
    section('account', '계정', [
      card('로그인 정보', `<dl class="settings-dl"><dt>이메일</dt><dd data-settings-email>${escape(user.email || '등록된 이메일 없음')}</dd>
        <dt>가입일</dt><dd>${user.created_at ? new Date(user.created_at).toLocaleDateString('ko-KR') : '-'}</dd></dl>`),
      hasPassword ? card('비밀번호 변경', `<form class="settings-form" id="password-form" novalidate>
        <div class="field"><label for="current-password">현재 비밀번호</label><input id="current-password" type="password" autocomplete="current-password" required><p class="field-error" id="current-password-error" hidden></p></div>
        <div class="field"><label for="new-password">새 비밀번호</label><input id="new-password" type="password" autocomplete="new-password" required minlength="8" aria-describedby="new-password-hint"><p class="field-hint" id="new-password-hint">8자 이상, 영문과 숫자를 함께 사용해주세요.</p><p class="field-error" id="new-password-error" hidden></p></div>
        <div class="field"><label for="new-password-confirm">새 비밀번호 확인</label><input id="new-password-confirm" type="password" autocomplete="new-password" required><p class="field-error" id="new-password-confirm-error" hidden></p></div>
        <button class="button primary" type="submit">비밀번호 변경</button></form>`)
        : card('비밀번호', `<p class="field-hint">${escape(identities.map(id => providers[id] || id).join(', '))} 간편 로그인 계정은 비밀번호 없이 로그인해요.</p>`),
      card('연결된 로그인 수단', `<ul class="settings-list">${identities.map(id => `<li><span>${id === 'email' ? '이메일·비밀번호' : escape(providers[id] || id)}</span><span class="badge">연결됨</span></li>`).join('')}</ul>
        <p class="field-hint">다른 간편 로그인 연결은 아직 지원하지 않아요.</p>`),
      card('보안', `<p>다른 기기나 브라우저에 남아 있는 로그인을 모두 종료해요.</p><button class="button secondary" type="button" data-signout-all>모든 기기에서 로그아웃</button>`),
    ].join('')),
    brand ? section('service', '관심사', card('관심사와 소식', member ? `<form class="settings-form" id="preference-form">
        <fieldset class="chip-group"><legend>관심 있는 하루</legend><div>${themes.map(([id, name]) => `<label class="chip-check"><input type="checkbox" name="interests" value="${id}"${member.interests.includes(id) ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div></fieldset>
        <fieldset class="chip-group"><legend>자주 가는 지역 <small>(최대 5곳)</small></legend><div>${districts.map(item => `<label class="chip-check"><input type="checkbox" name="regions" value="${escape(item.id)}"${member.regions.includes(item.id) ? ' checked' : ''}><span>${escape(item.name)}</span></label>`).join('')}</div></fieldset>
        <label class="check"><input type="checkbox" name="marketing"${member.marketing ? ' checked' : ''}><span>새 원하루와 이벤트 소식 받기 <small>(선택)</small></span></label>
        <button class="crayon" type="submit">저장</button></form>` : unavailable)) : section('service', '서비스', [
      card('관심사와 선호 지역', member ? `<form class="settings-form" id="preference-form">
        <fieldset class="chip-group"><legend>관심 있는 코스 테마</legend><div>${themes.map(([id, name]) => `<label class="chip-check"><input type="checkbox" name="interests" value="${id}"${member.interests.includes(id) ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div></fieldset>
        <fieldset class="chip-group"><legend>선호 지역 <small>(최대 5곳)</small></legend><div>${districts.map(item => `<label class="chip-check"><input type="checkbox" name="regions" value="${escape(item.id)}"${member.regions.includes(item.id) ? ' checked' : ''}><span>${escape(item.name)}</span></label>`).join('')}</div></fieldset>
        <label class="switch"><input type="checkbox" name="marketing"${member.marketing ? ' checked' : ''}><span>새 항로와 이벤트 소식 받기 <small>(선택)</small></span></label>
        <button class="button primary" type="submit">저장</button></form>` : unavailable),
      card('알림 설정', inbox ? `<ul class="settings-list switches">${Object.entries(noticeNames).map(([kind, name]) => `<li><label class="switch"><input type="checkbox" data-notice="${kind}"${inbox.preferences?.[kind] !== false ? ' checked' : ''}><span>${name}</span></label></li>`).join('')}</ul>` : unavailable),
      card('공개 범위', member ? `<dl class="settings-dl"><dt>프로필</dt><dd>${member.visible ? '공개' : '비공개'}</dd><dt>나의 배</dt><dd>${member.showBoat ? '공개' : '비공개'}</dd><dt>탐험 도감</dt><dd>${member.showCollection ? '공개' : '비공개'}</dd></dl>
        <a class="button secondary" href="/profile-settings">프로필 편집에서 바꾸기</a>` : unavailable),
      card('차단한 탐험가', blocks ? `<div data-block-list>${renderBlocks()}</div>` : unavailable),
    ].join('')),
    section('support', '고객 지원', [
      card('공지사항', notices?.items?.length ? `<ul class="settings-list">${notices.items.slice(0, 5).map(item => `<li><details><summary>${escape(item.title)}</summary><p>${escape(item.body)}</p></details></li>`).join('')}</ul>` : '<p class="field-hint">등록된 공지사항이 없어요.</p>'),
      card('자주 묻는 질문', `<div class="faq">${(brand ? wonharuFaq : faq).map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`),
      card('문의와 정책', `<ul class="settings-links"><li><a href="/contact">문의하기</a></li><li><a href="/terms">이용약관</a></li><li><a href="/privacy">개인정보 처리방침</a></li><li><a href="/location">위치정보 이용약관</a></li></ul>`),
    ].join('')),
    section('manage', '계정 관리', [
      card('로그아웃', `<p>이 기기에서 로그아웃해요.</p><button class="button secondary" type="button" data-settings-signout>로그아웃</button>`),
      card('계정 삭제', `${brand ? `<p>계정을 삭제하면 내가 그린 하루와 사진·영상, 좋아요·보관함, 프로필이 즉시 삭제되고 되돌릴 수 없어요. 자세한 내용은 <a class="text-link" href="/privacy">개인정보 처리방침</a>을 확인해주세요.</p>` : `<p>계정을 삭제하면 프로필, 항해 기록과 사진, 항해일지, 댓글, 반응, 업적과 보상이 즉시 삭제되고 되돌릴 수 없어요.
        다른 탐험가가 이미 탐험한 내 공개 코스는 그 사람의 기록을 지키기 위해 내용을 지운 “삭제된 코스”로 남아요. 자세한 내용은 <a class="text-link" href="/privacy">개인정보 처리방침</a>을 확인해주세요.</p>`}
        <form class="settings-form" id="account-delete" novalidate>
        ${hasPassword ? '<div class="field"><label for="delete-password">비밀번호 확인</label><input id="delete-password" type="password" autocomplete="current-password" required><p class="field-error" id="delete-password-error" hidden></p></div>'
          : `<p class="field-hint">간편 로그인 계정은 15분 안에 다시 로그인해야 삭제할 수 있어요.</p>`}
        <div class="field"><label for="delete-confirm">확인을 위해 <strong>계정 삭제</strong>라고 입력해주세요</label><input id="delete-confirm" name="confirm" autocomplete="off" required><p class="field-error" id="delete-confirm-error" hidden></p></div>
        <button class="button danger" type="submit">계정과 데이터 삭제</button>
        ${hasPassword ? '' : '<button class="button secondary" type="button" data-reauth hidden>다시 로그인하기</button>'}</form>`, ' data-danger'),
    ].join('')),
  ].join('');
  // Restore the anchor once the content exists.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

  qs('#password-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const current = qs('#current-password'), next = qs('#new-password'), again = qs('#new-password-confirm');
    const ok = [fieldError(current, current.value ? '' : '현재 비밀번호를 입력해주세요.'), fieldError(next, passwordError(next.value)),
      fieldError(again, again.value !== next.value ? '비밀번호가 일치하지 않아요.' : '')].every(Boolean);
    if (!ok) return qs('#password-form [aria-invalid=true]').focus();
    const button = event.submitter;
    busy(button, true, '변경 중…');
    try {
      const check = await ctx.client.auth.signInWithPassword({ email: user.email, password: current.value });
      if (check.error) { fieldError(current, '현재 비밀번호가 올바르지 않아요.'); current.focus(); return; }
      const { error } = await ctx.client.auth.updateUser({ password: next.value });
      if (error) throw error;
      event.target.reset();
      status('비밀번호를 변경했어요.', 'success');
    } catch (error) { status(readableError(error)); }
    finally { busy(button, false); }
  });
  qs('#preference-form')?.addEventListener('change', event => {
    if (event.target.name !== 'regions') return;
    const boxes = qsa('#preference-form input[name=regions]');
    const count = boxes.filter(box => box.checked).length;
    for (const box of boxes) box.disabled = !box.checked && count >= 5;
  });
  qs('#preference-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target, button = event.submitter;
    busy(button, true, '저장 중…');
    try {
      await api('/member/preferences', { method: 'PUT', token: token(), body: {
        interests: qsa('input[name=interests]:checked', form).map(box => box.value), regions: qsa('input[name=regions]:checked', form).map(box => box.value),
        marketing: form.elements.marketing.checked } });
      status('관심사와 알림 동의를 저장했어요.', 'success');
    } catch (error) { status(error.message); }
    finally { busy(button, false); }
  });
  body.addEventListener('change', async event => {
    const box = event.target.closest('[data-notice]');
    if (!box) return;
    box.disabled = true;
    try {
      await api('/community/notifications/preference', { method: 'PUT', token: token(), body: { kind: box.dataset.notice, enabled: box.checked } });
      status(`${noticeNames[box.dataset.notice]} 알림을 ${box.checked ? '켰어요' : '껐어요'}.`, 'success');
    } catch (error) { box.checked = !box.checked; status(error.message); }
    finally { box.disabled = false; }
  });
  body.addEventListener('click', async event => {
    const unblock = event.target.closest('[data-unblock]');
    if (unblock) {
      busy(unblock, true, '해제 중…');
      try {
        await api('/community/explorers/' + unblock.dataset.unblock + '/block', { method: 'PUT', token: token(), body: { active: false } });
        blockList = blockList.filter(item => item.id !== unblock.dataset.unblock);
        qs('[data-block-list]').innerHTML = renderBlocks();
        status('차단을 해제했어요.', 'success');
      } catch (error) { busy(unblock, false); status(error.message); }
    }
    if (event.target.closest('[data-signout-all]')) {
      const button = event.target.closest('[data-signout-all]');
      busy(button, true, '로그아웃 중…');
      const { error } = await ctx.client.auth.signOut({ scope: 'global' });
      if (error) { busy(button, false); return status(readableError(error)); }
      location.replace('/login?reason=signedout');
    }
    if (event.target.closest('[data-settings-signout]')) {
      await ctx.client.auth.signOut();
      location.replace('/login?reason=signedout');
    }
    if (event.target.closest('[data-reauth]')) {
      const provider = identities.find(id => providers[id]);
      await ctx.client.auth.signOut({ scope: 'local' });
      try { await ctx.startOAuth(ctx.client, provider === 'naver' ? ctx.config.naverProvider : provider, window, '/settings#manage'); }
      catch (error) { status(readableError(error)); }
    }
  });
  qs('#account-delete').addEventListener('submit', async event => {
    event.preventDefault();
    const confirm = qs('#delete-confirm'), password = qs('#delete-password');
    const ok = [fieldError(confirm, confirm.value !== '계정 삭제' ? '“계정 삭제”를 정확히 입력해주세요.' : ''), !password || fieldError(password, password.value ? '' : '비밀번호를 입력해주세요.')].every(Boolean);
    if (!ok) return qs('#account-delete [aria-invalid=true]').focus();
    const button = event.submitter;
    busy(button, true, '삭제 중…');
    try {
      if (password) {
        // A fresh password sign-in proves it is the owner and satisfies the server's recent sign-in check.
        const check = await ctx.client.auth.signInWithPassword({ email: user.email, password: password.value });
        if (check.error) { busy(button, false); fieldError(password, '비밀번호가 올바르지 않아요.'); return password.focus(); }
      }
      await api('/account', { method: 'DELETE', token: token(), body: { confirm: confirm.value } });
      await window.daylogAuth.signOut?.();
      location.replace('/?deleted=1');
    } catch (error) {
      busy(button, false);
      status(error.message);
      if (error.reauth) { const again = qs('[data-reauth]'); if (again) again.hidden = false; }
    }
  });
}

const mounts = { login, signup, forgot, reset, 'verify-email': verifyEmail, welcome, settings };
export function mountMemberPage(page, ctx) {
  const run = mounts[page];
  if (!run) return;
  // data-member-ready tells tests (and styles) that the page's handlers are attached.
  Promise.resolve(run(ctx)).catch(error => statusFor(document)(readableError(error)))
    .finally(() => { document.documentElement.dataset.memberReady = page; });
}
export { safeReturnPath };
