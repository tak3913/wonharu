// Design review hub (development only). Switches between isolated review accounts and API states.
const status = document.querySelector('[data-review-session]');
const authClient = () => new Promise(resolve => {
  const check = () => { const client = window.daylogAuth?.client?.(); if (client && window.daylogAuth.token() !== undefined) return resolve(client); setTimeout(check, 50); };
  check();
});
const mode = (document.cookie.match(/(?:^|; )daylog_review_mode=([^;]*)/) || [])[1] || '';
const show = async () => {
  await authClient();
  const user = window.daylogAuth.user?.();
  const modeText = { slow: ' · 상태: 로딩(지연)', error: ' · 상태: 오류' }[mode] || ' · 상태: 정상';
  status.textContent = (user ? `현재 ${user.email}(으)로 로그인되어 있어요.` : '현재 비로그인 상태예요.') + modeText;
  for (const button of document.querySelectorAll('[data-review-mode]')) button.setAttribute('aria-pressed', String(button.dataset.reviewMode === mode));
};
window.addEventListener('duck-auth-changed', show);
show();
document.addEventListener('click', async event => {
  const modeButton = event.target.closest('[data-review-mode]');
  if (modeButton) {
    document.cookie = 'daylog_review_mode=' + modeButton.dataset.reviewMode + '; path=/; SameSite=Lax' + (modeButton.dataset.reviewMode ? '' : '; max-age=0');
    location.reload();
    return;
  }
  const control = event.target.closest('[data-review-as]');
  if (!control) return;
  event.preventDefault();
  const client = await authClient();
  const email = control.dataset.reviewAs, href = control.dataset.href;
  const current = window.daylogAuth.user?.()?.email || '';
  status.textContent = '계정을 전환하고 있어요.';
  if (current !== email) {
    if (current) await client.auth.signOut({ scope: 'local' });
    if (email) {
      // Only the isolated review server accepts this; the real Supabase rejects it.
      const { error } = await client.auth.signInWithPassword({ email, password: 'design-review' });
      if (error) { status.textContent = '검수 계정으로 전환하지 못했어요: ' + error.message; return; }
    }
  }
  if (href) location.assign(href); else location.reload();
});
