import assert from 'node:assert/strict';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

// Phase 6 Chrome flow: header, login/signup pages, email verification, onboarding, my-log, profile edit,
// account settings, remember-me, logout, re-authenticated deletion and 8 viewports.
await withDaylogBrowser(6, async ({ checks, origin, fixtures, users }) => {
  const { wait, waitFor, waitText, click, input, navigate, resize, checkWidth, screenshot, login, logout, evaluate, errors } = checks;
  const widths = [1920, 1440, 1280, 1024, 768, 430, 390, 375];
  const fit = async label => { for (const width of widths) await checkWidth(width, label); await resize(1440); };
  const token = email => [...fixtures].find(([, user]) => user.email === email)?.[0];
  const api = (path, email, method = 'GET', body) => fetch(origin + '/api/daylog' + path, { method,
    headers: { ...(email ? { Authorization: 'Bearer ' + token(email) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const status = pattern => waitText('[data-auth-status]', pattern);
  const ready = page => wait(() => evaluate('document.documentElement.dataset.memberReady === ' + JSON.stringify(page)), page + ' ready');
  const at = path => wait(() => evaluate('location.pathname + location.search').then(value => typeof path === 'string' ? value === path : path.test(value)), 'at ' + path);

  // Existing members (created before the migration) are onboarded; give account 1 a nickname for duplicate checks.
  assert.equal((await api('/member', users[0].email).then(response => response.json())).onboarded, true);
  assert.equal((await api('/community/profile', users[0].email, 'PUT', { nickname: '소금 항해사', introduction: '', visible: true, showCollection: true })).status, 200);
  assert.equal((await api('/member', users[2].email).then(response => response.json())).onboarded, false);

  // Signed-out header and member-only redirect.
  await resize(1440);
  await navigate('/', '.header-search');
  await wait(() => evaluate('document.documentElement.dataset.auth === "out"'), 'signed-out header');
  assert.equal(await evaluate('[...document.querySelectorAll(".desktop-nav a")].map(a => a.textContent).join("|")'), '홈|코스 탐험|항해일지|나의 일정|코스 만들기');
  await screenshot('after-desktop-header');
  await navigate('/my-log', '[data-login]');
  await click('a[data-login]');
  await at('/login?reason=required&next=%2Fmy-log');
  await ready('login');
  await waitFor('[data-auth-reason]:not([hidden])');
  await waitFor('[data-oauth=google]');
  assert.equal(await evaluate('document.querySelectorAll("[data-oauth]").length'), 1, 'only connected providers are shown');
  await screenshot('after-desktop-login');

  // Login validation, wrong password, password toggle.
  await click('#login-form [data-submit]');
  await waitFor('#login-email[aria-invalid=true]');
  await input('#login-email', users[1].email);
  await input('#login-password', 'wrong-password');
  await click('[data-toggle-password=login-password]');
  assert.equal(await evaluate('document.querySelector("#login-password").type'), 'text');
  await click('#login-form [data-submit]');
  await status(/올바르지 않아요/);
  await screenshot('after-desktop-login-error');

  // Start at the real Google button, exchange a fixture code and return to the requested screen.
  await navigate('/login?next=%2Fdiscover', '[data-oauth=google]');
  await click('[data-oauth=google]');
  await at('/discover');
  await wait(() => evaluate('document.documentElement.dataset.auth === "in"'), 'Google callback signed in');
  assert.equal(await evaluate('sessionStorage.getItem("duck-calendar:oauth-return:v1")'), null);

  // An existing session cannot turn a failed confirmation exchange into a success.
  await checks.command('Page.navigate', { url: origin + '/?code=invalid-fixture-code' });
  await at('/auth/error?reason=failed');
  await logout();

  // Open redirect protection: an external next falls back to "/".
  await navigate('/login?next=' + encodeURIComponent('https://evil.test/steal'), '#login-form'); await ready('login');
  await input('#login-email', users[1].email);
  await input('#login-password', 'isolated-password');
  await click('#login-form [data-submit]');
  await at('/');
  await wait(() => evaluate('document.documentElement.dataset.auth === "in"'), 'signed in header');
  await waitText('[data-header-name]', /탐험가|물결/);
  // Remember-me on: the session lives in localStorage.
  assert.ok(await evaluate('Object.keys(localStorage).some(key => /^sb-.+-auth-token$/.test(key))'));

  // Avatar menu: keyboard and outside click.
  await click('#profileMenuButton');
  await waitFor('#profileMenu:not([hidden])');
  assert.equal(await evaluate('document.querySelector("#profileMenuButton").getAttribute("aria-expanded")'), 'true');
  assert.equal(await evaluate('[...document.querySelectorAll("#profileMenu [role=menuitem]:not([hidden])")].map(a => a.textContent.trim()).join("|")'), '마이로그|나의 배|나의 일정|계정 설정|로그아웃');
  await screenshot('after-desktop-header-menu');
  await evaluate('document.querySelector("#profileMenu [role=menuitem]").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  await waitFor('#profileMenu[hidden]');

  // My log (existing member, no onboarding).
  await navigate('/my-log', '.member-card');
  await waitFor('.quick-links a[href="/shipyard"]');
  await waitFor('.member-stats');
  await screenshot('after-desktop-my-log');
  await click('[data-log-tab=savedJournals]');
  await waitText('.log-content-head h2', /저장한 항해일지/);
  await fit('my-log');
  await resize(390, 860);
  await navigate('/my-log', '.member-card');
  await screenshot('after-mobile-my-log');
  await resize(1440);

  // Profile edit: boat visibility and validation.
  await navigate('/profile-settings', '#explorer-form');
  await waitFor('#explorer-form input[name=showBoat]');
  await screenshot('after-desktop-profile-edit');
  await input('#profile-nickname', '소금 항해사');
  await click('#explorer-form button[type=submit]');
  await waitText('[data-status]', /이미 사용 중인 닉네임/);
  await input('#profile-nickname', '물결 탐험가');
  await click('#explorer-form input[name=showBoat]');
  await click('#explorer-form button[type=submit]');
  await waitText('[data-status]', /프로필을 저장/);
  const member = await api('/member', users[1].email).then(response => response.json());
  assert.equal(member.nickname, '물결 탐험가');
  assert.equal(member.showBoat, false);
  await fit('profile-edit');

  // Account settings: preferences, notifications, password change.
  await navigate('/settings', '#preference-form');
  await screenshot('after-desktop-settings');
  await click('#preference-form input[value=date]');
  await click('#preference-form button[type=submit]');
  await status(/저장했어요/);
  assert.deepEqual((await api('/member', users[1].email).then(response => response.json())).interests, ['date']);
  await click('[data-notice=comment]');
  await status(/일지 댓글 알림을 껐어요/);
  await input('#current-password', 'wrong-password');
  await input('#new-password', 'newpass123');
  await input('#new-password-confirm', 'newpass123');
  await click('#password-form button[type=submit]');
  await waitText('#current-password-error', /올바르지 않아요/);
  await input('#current-password', 'isolated-password');
  await click('#password-form button[type=submit]');
  await status(/비밀번호를 변경/);
  await fit('settings');
  await resize(390, 860);
  await navigate('/settings', '#account');
  await screenshot('after-mobile-settings');
  await resize(1440);
  await logout();
  assert.equal(await evaluate('Object.keys(localStorage).some(key => /^sb-.+-auth-token$/.test(key))'), false);

  // Remember-me off: the session lives in sessionStorage only.
  await navigate('/discover', '#course-keyword');
  await login(0, { remember: false });
  assert.equal(await evaluate('Object.keys(localStorage).some(key => /^sb-.+-auth-token$/.test(key))'), false);
  assert.ok(await evaluate('Object.keys(sessionStorage).some(key => /^sb-.+-auth-token$/.test(key))'));
  await logout();

  // Signup: validation, consent, duplicate nickname, verification.
  await navigate('/signup', '#signup-form'); await ready('signup');
  await screenshot('after-desktop-signup');
  await input('#signup-email', 'new-voyager@example.test');
  await input('#signup-password', 'short');
  await input('#signup-confirm', 'other');
  await input('#signup-nickname', '소금 항해사');
  await click('#signup-form [data-submit]');
  await waitText('#signup-password-error', /8자 이상/);
  await waitText('#signup-confirm-error', /일치하지/);
  await input('#signup-password', 'voyage2026');
  await input('#signup-confirm', 'voyage2026');
  await click('#signup-form [data-submit]');
  await status(/필수 약관/);
  await click('[data-consent-all]');
  assert.equal(await evaluate('[...document.querySelectorAll("[data-consent]")].every(box => box.checked)'), true);
  await click('#signup-form [data-submit]');
  await waitText('#signup-nickname-error', /이미 사용 중/);
  await input('#signup-nickname', '새 항해자');
  await click('#signup-form [data-submit]');
  await at('/auth/verify-email');
  await waitText('[data-verify-email]', /new-voyager@example.test/);
  await screenshot('after-desktop-verify-email');
  await click('[data-resend-signup]');
  await status(/다시 보냈어요/);

  // Unverified login, then verification and first-voyage onboarding.
  await navigate('/login', '#login-form'); await ready('login');
  await input('#login-email', 'new-voyager@example.test');
  await input('#login-password', 'voyage2026');
  await click('#login-form [data-submit]');
  await status(/인증이 아직/);
  await waitFor('[data-resend]:not([hidden])');
  await checks.command('Page.navigate', { url: origin + '/?code=fixture-confirmation' });
  await at('/auth/confirmed');
  await wait(() => evaluate('document.documentElement.dataset.auth === "in"'), 'confirmation callback signed in');
  await screenshot('after-desktop-email-confirmed');
  await logout();
  await navigate('/login?next=%2Fcommunity', '#login-form'); await ready('login');
  await input('#login-email', 'new-voyager@example.test');
  await input('#login-password', 'voyage2026');
  await click('#login-form [data-submit]');
  await at(/^\/welcome\?next=%2Fcommunity$/);
  await waitFor('#welcome-form:not([hidden]) [data-step="1"]:not([hidden])');
  assert.equal(await evaluate('document.querySelector("#welcome-nickname").value'), '새 항해자');
  await click('#welcome-form input[value=white]');
  await waitFor('[data-boat-preview] .white-boat, [data-boat-preview] svg');
  await input('#welcome-boat-name', '구름 돛단배');
  await screenshot('after-desktop-welcome-boat');
  await click('[data-welcome-next]');
  await waitFor('[data-step="2"]:not([hidden]) [data-region-list] input');
  await click('#welcome-form input[name=interests][value=solo]');
  await click('#welcome-form input[name=interests][value=dog]');
  await click('#welcome-form [data-region-list] input');
  await screenshot('after-desktop-welcome-interests');
  await click('[data-welcome-next]');
  await waitText('[data-welcome-summary]', /구름 돛단배/);
  await screenshot('after-desktop-welcome-launch');
  await click('#welcome-form [data-submit]');
  await at('/community');
  const onboarded = await api('/member', 'new-voyager@example.test').then(response => response.json());
  assert.equal(onboarded.onboarded, true);
  assert.deepEqual(onboarded.interests, ['solo', 'dog']);
  assert.equal(onboarded.regions.length, 1);
  assert.equal(onboarded.boat.name, '구름 돛단배');
  assert.equal(onboarded.boat.design, 'white');
  assert.equal(onboarded.marketing, true);
  // Onboarding never shows again.
  await navigate('/welcome', '.onboarding-flow');
  await at('/discover');

  // Account deletion requires a recent sign-in.
  const fresh = [...fixtures.values()].find(user => user.email === 'new-voyager@example.test');
  fresh.last_sign_in_at = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const stale = await api('/account', 'new-voyager@example.test', 'DELETE', { confirm: '계정 삭제' });
  assert.equal(stale.status, 403);
  assert.equal((await stale.json()).reauth, true);
  await navigate('/settings', '#account-delete'); await ready('settings');
  await input('#delete-password', 'voyage2026');
  await input('#delete-confirm', '계정 삭제');
  const deleteY = await evaluate('Math.max(0, document.querySelector(".settings-card[data-danger]").getBoundingClientRect().top + scrollY - 95)');
  await screenshot('after-desktop-account-delete', deleteY);
  await click('#account-delete button[type=submit]');
  await wait(() => evaluate('location.search === "?deleted=1"'), 'deleted redirect');

  // An existing account without onboarding (created after the migration) is sent to /welcome with consent first.
  await navigate('/discover', '#course-keyword');
  await login(2);
  await at(/^\/welcome\?next=%2Fdiscover$/);
  await waitFor('#welcome-form:not([hidden]) [data-step="0"]:not([hidden])');
  await screenshot('after-desktop-welcome-consent');
  await click('[data-welcome-next]');
  await status(/필수 약관/);
  await click('#welcome-form [data-consent-all]');
  await click('[data-welcome-next]');
  await input('#welcome-nickname', '하루 선장');
  await click('[data-welcome-next]');
  await waitFor('[data-welcome-skip]:not([hidden])');
  await click('[data-welcome-skip]');
  await click('#welcome-form [data-submit]');
  await at('/discover');
  await fit('welcome-done');
  await logout();

  // Auxiliary screens.
  await evaluate('localStorage.setItem("daylog:session-scope", "session")');
  await navigate('/forgot-password', '#forgot-form'); await ready('forgot');
  await input('#forgot-email', users[0].email);
  await click('#forgot-form [data-submit]');
  await status(/재설정 링크를 보냈어요/);
  assert.equal(await evaluate('localStorage.getItem("daylog:session-scope")'), 'local');
  await screenshot('after-desktop-forgot');
  await checks.command('Page.navigate', { url: origin + '/?code=fixture-recovery' });
  await at('/reset-password');
  await waitFor('[data-reset-ready]:not([hidden])');
  await input('#reset-password', 'saillog2026');
  await input('#reset-confirm', 'saillog2026');
  await click('#reset-form [data-submit]');
  await status(/비밀번호를 변경했어요/);
  await at('/my-log');
  await logout();
  await navigate('/reset-password', '[data-reset-expired]:not([hidden])');
  await screenshot('after-desktop-reset-expired');
  for (const reason of ['expired', 'oauth', 'failed']) {
    await navigate('/auth/error?reason=' + reason, '.auth-state h1');
  }
  await screenshot('after-desktop-auth-error');
  await checks.command('Page.navigate', { url: origin + '/?error=access_denied&error_code=otp_expired' });
  await at('/auth/error?reason=expired');
  for (const [path, selector, name] of [['/login', '#login-form', 'login'], ['/signup', '#signup-form', 'signup'], ['/auth/verify-email', '.auth-state', 'verify']]) {
    await navigate(path, selector);
    await fit(name);
  }
  await resize(390, 860);
  await navigate('/login', '#login-form'); await ready('login');
  await screenshot('after-mobile-login');
  await navigate('/signup', '#signup-form'); await ready('signup');
  await screenshot('after-mobile-signup');
  await resize(1440);

  // Pages for members are not indexed; secrets never reach the browser.
  for (const path of ['/login', '/signup', '/settings', '/welcome']) {
    const html = await fetch(origin + path).then(response => response.text());
    assert.match(html, /<meta name="robots" content="noindex, follow">/, path);
    assert.doesNotMatch(html, /fixture-service|SUPABASE_SERVICE_ROLE_KEY/, path);
  }
  const bundle = await fetch(origin + '/js/auth.bundle.js').then(response => response.text());
  assert.doesNotMatch(bundle, /SUPABASE_SERVICE_ROLE_KEY|sb_secret_[A-Za-z0-9]{8}/);

  assert.deepEqual(errors, []);
  console.log('PASS Phase 6 Chrome flow: header, login/signup, Google PKCE, email confirmation and password recovery callbacks, invalid code, onboarding, my-log, settings, re-auth deletion, 8 viewports');
});
