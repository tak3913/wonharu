import assert from 'node:assert/strict';
import { BRAND } from '../public/js/brand.js';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(6, async ({ origin, checks }) => {
  const { checkWidth, click, evaluate, input, navigate, resize, screenshot, wait, waitFor, waitText } = checks;
  for (const [path, selector] of [
    ['/', '.hero-copy'],
    ['/discover', '#course-keyword'],
    ['/community', '[data-page=community] h1'],
    ['/login', '#login-form'],
    ['/signup', '#signup-form'],
    ['/auth/verify-email', '.auth-state h1'],
    ['/calendar', '#calendarGrid'],
    ['/explore', '#explorePage'],
    ['/terms', 'h1'],
    ['/privacy', 'h1'],
    ['/admin.html', 'h1'],
  ]) {
    await navigate(path, selector);
    assert.match(await evaluate('document.title'), /SAIL로/, path);
    const logo = 'header img[alt="SAIL로"], .auth-panel img[alt="SAIL로"]';
    await wait(() => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(logo)})).some(img =>
      img.complete && img.naturalWidth > 0 && img.getAttribute('src') === ${JSON.stringify(BRAND.logo)})`), path + ' SAIL로 logo');
    assert.equal(await evaluate('document.querySelector("link[rel=manifest]").getAttribute("href")'), '/manifest.webmanifest', path);
    for (const width of [1440, 768, 390, 375, 320]) await checkWidth(width, path);
  }

  await resize(1440, 900);
  await navigate('/', '.hero-description');
  assert.deepEqual(await evaluate(`['.hero .eyebrow', '.hero-slogan', '.hero-description'].map(selector =>
    document.querySelector(selector).textContent.trim())`), [BRAND.introduction, BRAND.slogan, BRAND.description]);
  await screenshot('desktop-home');
  await checks.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate('document.activeElement.className'), 'skip-link');
  await input('#home-search-input', '성수');
  await click('#home-search-options [data-region-option=seongsu]');
  await wait(() => evaluate('new URL(location.href).searchParams.get("region") === "seongsu"'), 'region choice preserves URL');

  await resize(390, 844);
  await navigate('/discover', '#course-keyword');
  await click('.mobile-filter');
  await waitFor('#filter-dialog[open] #filters');
  await evaluate(`{ const field = document.querySelector('select[name=category]'); field.value = 'date';
    field.dispatchEvent(new Event('change', {bubbles:true})); }`);
  await wait(() => evaluate('new URL(location.href).searchParams.get("category") === "date"'), 'theme filter preserves URL');
  await click('#filter-dialog .button[data-dismiss]');
  await waitText('#result-count', /0/);
  await screenshot('mobile-discover-empty');

  await navigate('/community', '[data-page=community] h1');
  assert.equal(await evaluate('Boolean(document.querySelector(\'.mobile-nav a[href="/discover"][aria-current]\'))'), false);
  await navigate('/', '.hero-description');
  await screenshot('mobile-home');

  const manifest = await fetch(origin + '/manifest.webmanifest').then(response => response.json());
  assert.equal(manifest.name, BRAND.name);
  assert.equal(manifest.short_name, BRAND.name);
  assert.equal(manifest.description, BRAND.introduction);
  for (const entry of manifest.icons) {
    const response = await fetch(origin + entry.src);
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), entry.sizes);
  }
  assert.deepEqual(checks.errors, []);
  console.log('PASS Chrome SAIL로 branding, Phase 1 filters and empty state, legacy pages, responsive navigation and PWA icons');
});
