import { createAuthClient, consumeReturnPath, finishOAuth } from './auth-client.js';

async function init() {
  let returnPath = '/';
  try { returnPath = consumeReturnPath(sessionStorage, location.origin); }
  catch { /* The callback can still complete when sessionStorage is unavailable. */ }
  const back = document.getElementById('authReturn');
  // A cancelled or refused provider login goes to the DAYLOG error screen with a retry button.
  const params = new URLSearchParams(location.search);
  if (params.has('error') || params.has('error_description')) { location.replace('/auth/error?reason=oauth'); return; }
  back.href = returnPath;
  try {
    const response = await fetch('/api/auth/config', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || '로그인 설정을 불러오지 못했습니다.');
    const client = createAuthClient(config, true);
    await finishOAuth(client, location.href);
    history.replaceState({}, '', location.pathname);
    location.replace(returnPath);
  } catch (error) {
    history.replaceState({}, '', location.pathname);
    if (!/[가-힣]/.test(error?.message || '')) console.warn('[auth-callback]', error);
    document.getElementById('callbackMessage').textContent = /[가-힣]/.test(error?.message || '') ? error.message : '로그인을 완료하지 못했습니다. 다시 시도해주세요.';
    back.hidden = false;
  }
}
init();
