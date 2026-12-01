#!/usr/bin/env node
// Captures every DAYLOG screen at 1440px and 390px from the isolated design-review server.
//   node scripts/capture-daylog-screens.js [outDir]     (default docs/daylog-phase6.1/screenshots)
// Needs Playwright with Chromium (CHROME_PATH may point to another Chromium/Chrome binary).
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }
const out = process.argv[2] || 'docs/daylog-phase6.1/screenshots';
await mkdir(out, { recursive: true });
const port = process.env.REVIEW_PORT || '4123';
const server = spawn(process.execPath, ['scripts/daylog-review-server.js'], { env: { ...process.env, REVIEW_PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
const origin = await new Promise((resolve, reject) => {
  server.stdout.on('data', chunk => { const match = String(chunk).match(/→ (http:\/\/\S+)\/design-review/); if (match) resolve(match[1]); });
  server.on('exit', code => reject(new Error('review server exited ' + code)));
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const accounts = { out: '', member: 'voyager2@example.test', creator: 'voyager1@example.test', empty: 'voyager3@example.test', new: 'new-member@review.test' };
const ids = await (async () => {
  const page = await browser.newPage();
  await page.route(url => !url.href.startsWith(origin), route => route.abort());
  await page.goto(origin + '/design-review');
  const hrefs = await page.$$eval('.review-list a', links => links.map(link => link.getAttribute('href')));
  await page.close();
  const find = pattern => hrefs.find(href => pattern.test(href));
  return { course: find(/^\/courses\//), active: find(/^\/voyages\/[^?]+$/), journal: find(/^\/journals\//), explorer: find(/^\/explorers\//) };
})();
const completed = ids.journal.split('/').pop();
const screens = [
  ['nav-signed-out', '/', 'out', { clip: true }], ['nav-signed-in', '/', 'member', { clip: true }],
  ['home', '/', 'out'], ['home-member', '/', 'member'], ['discover', '/discover', 'out'], ['course-detail', ids.course, 'out'], ['course-create', '/create-course?new=1', 'creator'],
  ['login', '/login', 'out'], ['signup', '/signup', 'out'], ['verify-email', '/auth/verify-email', 'out'], ['email-confirmed', '/auth/confirmed', 'out'],
  ['auth-error', '/auth/error?reason=expired', 'out'], ['forgot-password', '/forgot-password', 'out'], ['reset-password-expired', '/reset-password', 'out'],
  ['welcome', '/welcome', 'new'], ['my-log', '/my-log', 'member'], ['my-log-empty', '/my-log', 'empty'], ['my-log-voyages', '/my-log?tab=voyages', 'member'],
  ['profile-edit', '/profile-settings', 'member'], ['settings', '/settings', 'member'],
  ['voyage-active', ids.active, 'member'], ['voyage-completed', '/voyages/' + completed, 'member'], ['voyage-journal-edit', '/voyages/' + completed + '?view=journal', 'member'],
  ['journal-public', ids.journal, 'out'], ['shipyard', '/shipyard', 'member'], ['collection', '/collection', 'member'], ['achievements', '/collection?tab=achievements', 'member'],
  ['community', '/community', 'member'], ['explorer', ids.explorer, 'member'], ['notifications', '/notifications', 'creator'], ['calendar', '/calendar', 'member'],
  ['operations', '/operations', 'creator'], ['reports', '/community/reports', 'creator'], ['admin-legacy', '/admin.html', 'out'], ['design-review', '/design-review', 'out'],
];
const failures = [];
for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: device === 'mobile', hasTouch: device === 'mobile', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  // Only the review server is reachable; fonts/tiles from CDNs are skipped (a locally installed Pretendard is used if present).
  await context.route(url => !url.href.startsWith(origin), route => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let current = null;
  for (const [name, path, who, options = {}] of screens) {
    if (!path) { failures.push(`${device}-${name}: no review data`); continue; }
    if (current !== who) {
      await page.goto(origin + '/design-review');
      await page.waitForFunction(() => window.daylogAuth?.token() !== undefined && window.daylogAuth?.client?.());
      await page.evaluate(async email => {
        const client = window.daylogAuth.client();
        await client.auth.signOut({ scope: 'local' });
        if (email) { const { error } = await client.auth.signInWithPassword({ email, password: 'design-review' }); if (error) throw error; }
      }, accounts[who]);
      current = who;
    }
    await page.goto(origin + path, { waitUntil: 'load' }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(700);
    await page.evaluate(() => document.fonts?.ready);
    const file = `${out}/${device}-${name}.png`;
    if (options.clip) await page.screenshot({ path: file, clip: { x: 0, y: 0, width: viewport.width, height: device === 'mobile' ? viewport.height : 120 } });
    else await page.screenshot({ path: file, fullPage: true });
    if (name === 'nav-signed-in' && device === 'desktop') {
      await page.click('#profileMenuButton').catch(() => {});
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${out}/desktop-nav-member-menu.png`, clip: { x: 0, y: 0, width: 1440, height: 420 } });
      await page.keyboard.press('Escape');
    }
    const landed = new URL(page.url()).pathname;
    if (landed !== path.split('?')[0]) failures.push(`${device}-${name}: landed on ${landed}`);
  }
  if (errors.length) failures.push(`${device} page errors: ${[...new Set(errors)].join(' | ')}`);
  await context.close();
}
await browser.close();
server.kill();
console.log(`screenshots: ${out} (${screens.length} screens × 2 sizes)`);
if (failures.length) console.log('notes:\n  ' + failures.join('\n  '));
