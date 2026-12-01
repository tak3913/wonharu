import assert from 'node:assert/strict';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

// Phase 5 browser flow on the real Express app and isolated PostgreSQL (Auth and Storage are test responses).
await withDaylogBrowser(5, async ({ checks, origin, fixtures }) => {
  const { wait, waitFor, waitText, click, input, navigate, resize, checkWidth, screenshot, login, logout, attachPhoto, evaluate, errors } = checks;
  const widths = [1920, 1440, 1280, 1024, 768, 430, 390, 375];
  const tokens = [...fixtures.keys()];
  const api = (path, index, method = 'GET', body) => fetch(origin + '/api/daylog' + path, { method,
    headers: { ...(index === undefined ? {} : { Authorization: 'Bearer ' + tokens[index] }), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const fit = async label => { for (const width of widths) await checkWidth(width, label); await resize(1440); };

  // Anonymous visitor: onboarding, policy pages, no admin access.
  await resize(1440);
  await navigate('/', '#home-intro .onboarding');
  assert.equal(await evaluate('document.querySelectorAll(".intro-steps li").length'), 5);
  await screenshot('desktop-home-onboarding');
  for (const path of ['/terms', '/privacy', '/community-policy', '/location', '/report-guide', '/contact']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /검토용 초안/);
    assert.match(html, /<meta name="robots" content="index, follow">/);
  }
  await navigate('/privacy', '.policy-page h1');
  await screenshot('desktop-privacy');
  await fit('privacy');
  assert.equal((await api('/admin/overview')).status, 401);
  const robots = await (await fetch(origin + '/robots.txt')).text();
  assert.match(robots, /Disallow: \/operations/);

  // Admin (account 0): official course, featured slot, spot, notice.
  await login(0);
  assert.equal((await api('/admin/overview', 1)).status, 404, 'non-admin cannot read the dashboard');
  await navigate('/create-course?new=1', '[data-field=title]');
  await input('[data-field=title]', '서울숲에서 시작하는 성수 산책');
  await input('[data-field=description]', '숲길을 걷고 성수의 전시를 둘러보는 반나절 코스예요.');
  await input('[data-field=region]', 'seongsu');
  await click('[data-theme=date]');
  await attachPhoto('[data-upload="cover:0"]', 'seongsu');
  await waitFor('[data-remove-image="cover:0:0"]');
  await click('[data-next]');
  for (const [i, name, address] of [[0, '서울숲', '서울특별시 성동구 뚝섬로 273'], [1, '성수 전시 공간', '서울 성동구 연무장길']]) {
    await click('[data-manual]');
    await input(`[data-stop="${i}:name"]`, name);
    await input(`[data-stop="${i}:kind"]`, i ? '전시' : '산책');
    await input(`[data-stop="${i}:address"]`, address);
    await input(`[data-stop="${i}:stayMinutes"]`, '40');
  }
  await click('[data-geocode="0"]');
  await waitText('#day-toast', /주소 확인 서비스가 아직 설정되지/);
  await click('[data-step="2"]');
  await click('[data-publish]');
  await waitFor('[data-start-course]');
  const coursePath = await evaluate('location.pathname');

  await navigate('/operations', '.ops-cards');
  await screenshot('desktop-operations-overview');
  await fit('operations overview');
  await click('[data-ops-tab=courses]');
  await waitFor('.ops-course');
  await evaluate('document.querySelector(".ops-course [name=official]").checked = true; document.querySelector(".ops-course [name=featured]").checked = true');
  await input('.ops-course [name=priority]', '20');
  await input('.ops-course [name=checkedOn]', '2026-12-01');
  await click('.ops-course button[type=submit]');
  await waitText('[data-status]', /공식 추천은 확인 날짜와 출처|입력값을 확인/);
  await input('.ops-course [name=sources]', '서울숲 공식 누리집 운영 안내(2026-12-01 확인)');
  await click('.ops-course button[type=submit]');
  await waitText('[data-status]', /추천 설정을 저장/);
  await screenshot('desktop-operations-courses');
  await click('[data-ops-tab=spots]');
  await waitFor('.ops-spot');
  await input('.ops-spot [name=name]', '서울숲 공원');
  await input('.ops-spot [name=region]', 'seongsu');
  await input('.ops-spot [name=category]', 'walk');
  await input('.ops-spot [name=status]', 'published');
  await input('.ops-spot [name=address]', '서울특별시 성동구 뚝섬로 273');
  await input('.ops-spot [name=latitude]', '37.5444');
  await input('.ops-spot [name=longitude]', '127.0374');
  await input('.ops-spot [name=summary]', '넓은 잔디밭과 숲길이 있는 도심 공원이에요.');
  await click('.ops-spot button[type=submit]');
  await waitText('[data-status]', /장소를 저장/);
  await screenshot('desktop-operations-spots');
  await click('[data-ops-tab=notices]');
  await waitFor('[data-notice] [name=title]');
  await input('[data-notice] [name=title]', 'SAIL로 서울 베타 안내');
  await input('[data-notice] [name=body]', '서울 25개 자치구를 중심으로 공식 추천 항로를 준비하고 있어요.');
  await click('[data-notice] [name=published]');
  await click('[data-notice] button[type=submit]');
  await waitText('[data-status]', /공지를 저장/);
  await click('[data-ops-tab=actions]');
  await waitText('.ops-table', /course_update/);
  for (const action of ['spot_save', 'notice_save']) assert.match(await evaluate('document.querySelector(".ops-table").textContent'), new RegExp(action));
  await screenshot('desktop-operations-audit');
  await logout();

  // Home for a new visitor: operator pick is labelled, notice and verified spot are shown.
  await evaluate('localStorage.setItem("daylog:intro-dismissed","1")');
  await navigate('/', '.pick-badge');
  await waitFor('.notice-banner');
  await waitFor('.spot-card');
  assert.match(await evaluate('document.querySelector(".pick-badge").closest("section").textContent'), /인기 순위가 아닙니다/);
  assert.match(await evaluate('document.querySelector(".spot-card").textContent'), /SAIL로 직접 확인 · 2026-|확인/);
  await screenshot('desktop-home-featured');
  const spotY = await evaluate('Math.max(0, document.querySelector(".recommendations").getBoundingClientRect().top + scrollY - 95)');
  await screenshot('desktop-home-spots', spotY);
  await fit('home');
  await checkWidth(390, 'mobile home');
  await screenshot('mobile-home');
  await evaluate('window.scrollTo(0, document.querySelector(".recommendations").getBoundingClientRect().top + scrollY - 80)');
  await screenshot('mobile-home-spots', await evaluate('scrollY'));
  await resize(1440);
  await navigate(coursePath, '.official-note');
  assert.match(await evaluate('document.querySelector(".place-list a[href^=\\"https://map.kakao.com/link/\\"]")?.href || ""'), /map\.kakao\.com\/link\/(to|search)\//);
  await screenshot('desktop-official-course');

  // Creator (account 1): add a recommended spot to a new course; restrictions are enforced.
  await navigate('/', '.spot-card');
  await login(1);
  await waitFor('[data-spot-add]');
  await click('[data-spot-add]');
  await waitFor('[data-field=title]');
  await wait(() => evaluate('document.body.textContent.includes("추천 장소를 목적지에 추가")'), 'spot added toast');
  assert.equal((await api('/admin/users', 1)).status, 404);
  await navigate('/operations', '.community-empty');
  assert.match(await evaluate('document.querySelector(".community-empty").textContent'), /관리자 권한/);
  const admin = await api('/admin/users', 0).then(response => response.json());
  const creator = admin.items.find(user => user.id === 'aaaaaaaa-0000-4000-a000-000000000002');
  assert.ok(creator);
  assert.equal((await api('/admin/users/' + creator.id + '/flag', 0, 'PUT', { test: false, until: '2099-01-01T00:00:00Z', reason: '검증용 제한' })).status, 200);
  assert.equal((await api('/courses/' + coursePath.split('/').pop() + '/reaction', 1, 'PUT', { type: 'like', active: true })).status, 403);
  assert.equal((await api('/admin/users/' + creator.id + '/flag', 0, 'PUT', { test: true, until: null, reason: '' })).status, 200);
  await logout();

  // Account 2 deletes the account from account settings (re-entering the password).
  await login(2);
  await navigate('/settings', '#account-delete');
  const deleteY = await evaluate('Math.max(0, document.querySelector(".settings-card[data-danger]").getBoundingClientRect().top + scrollY - 95)');
  await screenshot('desktop-account-delete', deleteY);
  await input('#delete-password', 'isolated-password');
  await input('#delete-confirm', '계정 삭제');
  await click('#account-delete button[type=submit]');
  await wait(() => evaluate('location.search === "?deleted=1"'), 'deleted redirect');
  assert.equal((await api('/community/account', 2)).status, 401);
  await waitText('#day-toast', /계정과 데이터를 삭제/);

  assert.deepEqual(errors, []);
  console.log('PASS Phase 5 Chrome flow: onboarding, policies, admin console (official course, spot, notice, audit), operator-pick label, Kakao links, restriction, account deletion, 8 viewports');
});
