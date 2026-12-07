import { createClient } from '@supabase/supabase-js';

const RETURN_KEY = 'duck-calendar:oauth-return:v1';
const MAX_AGE = 15 * 60 * 1000;

// "로그인 유지" off keeps the Supabase session in sessionStorage (cleared when the browser closes);
// on keeps it in localStorage. The choice itself is stored so every page reads the same place.
export const SESSION_SCOPE_KEY = 'daylog:session-scope';
export function setSessionScope(remember, browser = globalThis) {
  try { browser.localStorage.setItem(SESSION_SCOPE_KEY, remember ? 'local' : 'session'); } catch { /* Defaults to local. */ }
}
export function sessionStore(browser = globalThis) {
  const pick = () => {
    try { return browser.localStorage.getItem(SESSION_SCOPE_KEY) === 'session' ? browser.sessionStorage : browser.localStorage; }
    catch { return null; }
  };
  return {
    getItem: key => pick()?.getItem(key) ?? null,
    setItem: (key, value) => pick()?.setItem(key, value),
    removeItem: key => { for (const store of ['localStorage', 'sessionStorage']) { try { browser[store].removeItem(key); } catch { /* ignore */ } } },
  };
}

export function createAuthClient(config, callback = false) {
  const legacyEmailLink = !callback && new URLSearchParams(globalThis.location?.hash?.slice(1)).has('access_token');
  return createClient(config.url, config.anonKey, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: !callback, flowType: legacyEmailLink ? 'implicit' : 'pkce',
      ...(globalThis.localStorage ? { storage: sessionStore() } : {}) },
  });
}

export function safeReturnPath(value, origin) {
  try {
    const url = new URL(value, origin);
    const screens = ['/', '/draw', '/library', '/my-calendar', '/seoul-events', '/sailro', '/index.html', '/culture-calendar.html', '/admin.html', '/calendar', '/calendar.html', '/explore', '/explore.html', '/discover', '/my-log', '/create-course', '/community', '/shipyard', '/collection', '/profile-settings', '/notifications', '/community/reports', '/settings', '/welcome', '/operations'];
    if (url.origin === origin && (screens.includes(url.pathname) || /^\/(?:courses|voyages|journals|explorers|day)\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url.pathname) || /^\/seoul-events\/(?:culture|kopis|db|official)\/[a-z0-9-]+$/i.test(url.pathname))) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Invalid destinations fall back to the calendar. */ }
  return '/';
}

export async function startOAuth(client, provider, browser = window, returnTo = browser.location.href) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (data.session) throw new Error('이미 로그인되어 있습니다. 계정을 바꾸려면 먼저 로그아웃해주세요.');
  browser.sessionStorage.setItem(RETURN_KEY, JSON.stringify({ path: safeReturnPath(returnTo, browser.location.origin), at: Date.now() }));
  browser.dispatchEvent(new Event('duck-before-oauth'));
  try {
    const result = await client.auth.signInWithOAuth({ provider, options: {
      redirectTo: browser.location.origin + '/auth-callback.html',
    } });
    if (result.error) throw result.error;
  } catch (error) {
    browser.sessionStorage.removeItem(RETURN_KEY);
    throw error;
  }
}

export function consumeReturnPath(storage, origin, now = Date.now()) {
  try {
    const saved = JSON.parse(storage.getItem(RETURN_KEY));
    storage.removeItem(RETURN_KEY);
    if (saved && Number.isFinite(saved.at) && now >= saved.at && now - saved.at < MAX_AGE) return safeReturnPath(saved.path, origin);
  } catch { /* Storage may be unavailable or invalid. */ }
  return '/';
}

export async function finishOAuth(client, href) {
  const url = new URL(href);
  if (url.searchParams.has('error') || url.searchParams.has('error_description')) {
    throw new Error('Google 등 간편 로그인이 취소되었거나 거부되었습니다. 다시 로그인해주세요.');
  }
  const code = url.searchParams.get('code');
  if (!code) throw new Error('로그인 코드가 없습니다. 원래 화면에서 다시 로그인해주세요.');
  const flowId = url.searchParams.get('sb_flow_id');
  const { data, error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error || !data.session) throw new Error('로그인을 완료하지 못했습니다. 로그인을 시작한 브라우저에서 다시 시도해주세요.');
  return data.session;
}
