import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';
import { isolatedDatabase } from './daylog-test-database.js';

export async function withDaylogBrowser(phase, verify) {
  const ids = [1,2,...(phase >= 3 ? [3] : [])].map(number => 'aaaaaaaa-0000-4000-a000-' + String(number).padStart(12,'0'));
  const users = ids.map((id, index) => ({ id, email: `voyager${index + 1}@example.test`, app_metadata: {},
    user_metadata: { name: ['소금', '물결', '하루'][index] }, aud: 'authenticated' }));
  const fixtures = new Map(users.map(user => {
    const jwt = Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 86400 })).toString('base64url');
    return ['eyJhbGciOiJIUzI1NiJ9.' + jwt + '.fixture', user];
  }));
  const db = await isolatedDatabase({ voyages:phase >= 3, community:phase === 4 });
  if (phase >= 3) await db.query('insert into auth.users values ($1)',[ids[2]]);
  const objects = new Map();
  const flags = { uploadFailure:phase === 2, writeFailure:phase === 2, reactionFailure:phase === 2, routeFailure:phase === 2,
    voyageUploadFailure:phase === 3 };
  let queue = Promise.resolve(), app;
  const queries = {
    daylog_public_courses: ['p_slug'],
    daylog_owner_courses: ['p_id'],
    daylog_save_course: ['p_id', 'p_revision', 'p_data', 'p_publish'],
    daylog_course_status: ['p_id', 'p_revision', 'p_status'],
    daylog_public_image_path: ['p_course', 'p_file'],
    daylog_image_deletable: ['p_path'],
    daylog_reactions: [],
    daylog_react: ['p_slug','p_type','p_active'],
    daylog_schedule: ['p_slug','p_date'],
    daylog_record_schedule: ['p_user', 'p_slug', 'p_date', 'p_revision', 'p_travel'],
    daylog_voyage_account: [],
    daylog_boat_update: ['p_name','p_design'],
    daylog_voyage_start: ['p_id','p_course','p_date'],
    daylog_voyage_detail: ['p_id'],
    daylog_visit_save: ['p_id','p_position','p_revision','p_write','p_status','p_note','p_locate','p_lat','p_lon','p_accuracy'],
    daylog_voyage_status: ['p_id','p_revision','p_write','p_status'],
    daylog_voyage_photo_reserve: ['p_user','p_id','p_position','p_photo','p_size','p_digest'],
    daylog_voyage_photo_ready: ['p_user','p_id','p_photo'],
    daylog_voyage_photo_delete: ['p_user','p_id','p_photo','p_finish'],
    daylog_voyage_photo_order: ['p_id','p_position','p_ids'],
    daylog_voyage_photo_access: ['p_user','p_id','p_photo'],
    daylog_journal_save: ['p_id','p_revision','p_write','p_title','p_intro','p_cover','p_public'],
    daylog_public_journal: ['p_id'],
    daylog_community_account: [],
    daylog_equipment_save: ['p_name','p_equipment'],
    daylog_profile_save: ['p_name','p_intro','p_visible','p_stamps'],
    daylog_profile: ['p_id'],
    daylog_profile_relations: ['p_id','p_inbound','p_offset'],
    daylog_follow: ['p_id','p_active'],
    daylog_block: ['p_id','p_active'],
    daylog_block_list: [],
    daylog_avatar_swap: ['p_user','p_file'],
    daylog_avatar_upload_allowed: [],
    daylog_avatar_path: ['p_id','p_file','p_viewer'],
    daylog_community_feed: ['p_mode','p_region','p_theme','p_offset'],
    daylog_journal_social: ['p_id','p_offset'],
    daylog_journal_react: ['p_id','p_kind','p_active'],
    daylog_journal_comment: ['p_id','p_comment','p_action','p_body'],
    daylog_inbox: ['p_offset'],
    daylog_inbox_read: ['p_id'],
    daylog_inbox_preference: ['p_kind','p_enabled'],
    daylog_report: ['p_kind','p_target','p_reason','p_detail'],
    daylog_admin_reports: ['p_offset'],
    daylog_admin_report_status: ['p_id','p_status'],
  };
  function query(role, user, sql, args = []) {
    const job = queue.then(async () => {
      await db.exec(`reset role; set request.jwt.claim.sub = '${user?.id || ''}'; set request.jwt.claims = '${JSON.stringify(user || {})}'; set role ${role}`);
      return db.query(sql, args);
    });
    queue = job.catch(() => {});
    return job;
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    if (process.env.DAYLOG_TRACE && /voyages|journals|images|storage/.test(path)) {
      res.on('finish', () => console.log(req.method, path, res.statusCode));
    }
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    const bytes = async () => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return Buffer.concat(chunks); };
    const parse = async () => JSON.parse((await bytes()).toString() || '{}');
    const bearer = req.headers.authorization?.replace(/^Bearer /i, '');
    const user = fixtures.get(bearer);
    const role = bearer === 'fixture-service' ? 'service_role' : user ? 'authenticated' : 'anon';
    try {
      if (path === '/auth/v1/token') {
        const { email } = await parse();
        const entry = [...fixtures].find(([, user]) => user.email === email);
        if (!entry) return send(400, { code: 'invalid_credentials' });
        return send(200, { access_token: entry[0], refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 86400, user: entry[1] });
      }
      if (path === '/auth/v1/user') return send(user ? 200 : 401, user || {});
      if (path === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
      if (path === '/rest/v1/rpc/is_seoul_event_admin') return send(200, false);
      if (path.startsWith('/rest/v1/rpc/')) {
        const name = path.split('/').pop();
        if (!Object.hasOwn(queries, name)) return send(404, {});
        if (name === 'daylog_save_course' && flags.writeFailure) { flags.writeFailure = false; return send(503, {}); }
        if (name === 'daylog_react' && flags.reactionFailure) { flags.reactionFailure = false; return send(503, {}); }
        const body = await parse();
        const args = queries[name].map(key => body[key] ?? null);
        const result = await query(role, user, 'select public.' + name + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as result', args);
        const rows = result.rows.map(row => row.result);
        return send(200, ['daylog_public_courses','daylog_owner_courses','daylog_community_feed','daylog_profile_relations','daylog_block_list','daylog_admin_reports'].includes(name)
          ? rows : rows[0]);
      }
      if (path === '/rest/v1/courses') {
        const course=url.searchParams.get('id')?.slice(3);
        return send(200,(await query(role,user,'select id from public.courses where id=$1',[course])).rows);
      }
      if (path === '/rest/v1/scheduled_courses') {
        const sql = req.method === 'DELETE' ? 'delete from public.scheduled_courses where course_id=$1 and schedule_date=$2' : 'select course_id,schedule_date::text,snapshot from public.scheduled_courses order by schedule_date';
        const args = req.method === 'DELETE' ? ['course_id', 'schedule_date'].map(key => url.searchParams.get(key).slice(3)) : [];
        const result = await query(role, user, sql, args);
        return send(200, result.rows);
      }
      const storage = path.match(/^\/storage\/v1\/object\/(daylog-course-images|daylog-voyage-photos|daylog-explorer-avatars)(?:\/(.+))?$/);
      const bucket = storage?.[1], file = storage?.[2];
      if (bucket && !file && req.method === 'DELETE') {
        const { prefixes } = await parse();
        for (const key of prefixes) {
          const { rows } = await query(role, user, 'delete from storage.objects where bucket_id=$1 and name=$2 returning name', [bucket,key]);
          if (rows.length) objects.delete(bucket+'/'+key);
        }
        return send(200, []);
      }
      if (file) {
        if (req.method === 'POST') {
          const failure = bucket === 'daylog-voyage-photos' ? 'voyageUploadFailure' : 'uploadFailure';
          if (flags[failure]) { flags[failure] = false; return send(503, { message: 'fixture storage failure' }); }
          const body = await bytes();
          await query(role, user, "insert into storage.objects values ($1,$2)", [bucket,file]);
          objects.set(bucket+'/'+file, body);
          return send(200, { Key: file, Id: file });
        }
        const { rows } = await query(role, user, 'select name from storage.objects where bucket_id=$1 and name=$2', [bucket,file]);
        const body = rows.length && objects.get(bucket+'/'+file);
        if (!body) return send(404, { message: 'missing' });
        res.writeHead(200, { 'content-type': 'image/webp' });
        return res.end(body);
      }
      if (path === '/fixtures/route/v1/foot/127.056,37.544;127.038,37.48' && !flags.routeFailure) {
        return send(200, { routes: [{ geometry: { coordinates: [[127.056,37.544],[127.05,37.53],[127.038,37.48]] }, duration: 1560, distance: 9600 }] });
      }
      if (path === '/api/events') return send(200, { events: [{ id: 'db:aaaaaaaa-0000-4000-a000-000000000010', title: '테스트 공개 전시', address: '서울 용산구 회나무로 77' }], hasMore: false });
      if (path === '/api/shows') return send(200, { shows: [], hasMore: false });
      if (path === '/api/exhibitions') return send(200, { exhibitions: [], hasMore: false });
      app(req, res);
    } catch (error) { if (process.env.DAYLOG_TRACE) console.log(path, error.code, error.message); send(error.code === '42501' ? 403 : 400, { code: error.code, message: error.message }); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  process.env.SUPABASE_URL = origin;
  process.env.SUPABASE_ANON_KEY = 'fixture-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service';
  process.env.DAYLOG_OSRM_URL = origin + '/fixtures';
  process.env.SITE_URL = origin;
  delete process.env.DAYLOG_DEMO;
  ({ default: app } = await import('../server.js'));

  const profile = await mkdtemp('/tmp/daylog-e2e-chrome-');
  const browser = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const chrome = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  const chromeExit = once(chrome, 'exit');
  chromeExit.catch(() => {});
  const out = process.env.DAYLOG_SCREENSHOTS || `docs/daylog-phase${phase}/screenshots`;
  let ws;
  async function wait(fn, label, timeout = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = await fn().catch(() => false);
      if (value) return value;
      await delay(40);
    }
    throw new Error('Timed out: ' + label);
  }
  try {
    await mkdir(out, { recursive: true });
    const port = await wait(async () => (await readFile(profile + '/DevToolsActivePort', 'utf8')).split('\n')[0], 'Chrome');
    const [target] = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json());
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await once(ws, 'open');
    const pending = new Map(), errors = [];
    let seq = 0;
    ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description);
      if (!message.id) return;
      const callback = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callback.reject(new Error(JSON.stringify(message.error)));
      else callback.resolve(message.result);
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const { result, exceptionDetails } = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    const visible = selector => evaluate('Boolean(document.querySelector(' + JSON.stringify(selector) + '))');
    const text = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ')?.textContent');
    const waitFor = selector => wait(() => visible(selector), selector);
    const waitText = (selector, pattern) => wait(async () => pattern.test(await text(selector)), selector + ' ' + pattern);
    // Lists can re-render after an auth refresh, so wait until the target exists before clicking.
    const click = async selector => { await waitFor(selector); return evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()'); };
    const input = (selector, value) => evaluate(`{ const field = document.querySelector(${JSON.stringify(selector)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('input',{bubbles:true})); field.dispatchEvent(new Event('change',{bubbles:true})); }`);
    const navigate = async (path, selector) => {
      await command('Page.navigate', { url: origin + path });
      await wait(() => evaluate('location.pathname === ' + JSON.stringify(path.split('?')[0]) + ' && Boolean(document.querySelector(' + JSON.stringify(selector) + '))'), path + ' ' + selector);
    };
    const resize = (width, height = 1040) => command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    const checkWidth = async (width, label) => {
      await resize(width, width < 768 ? 860 : 1040);
      await delay(80);
      assert.equal(await evaluate('innerWidth'), width, label);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), label + ' ' + width);
    };
    const screenshot = async (name, y = 0) => {
      await evaluate(`window.scrollTo(0,${y}); document.fonts.ready`);
      await delay(140);
      const shot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(resolve(out, name + '.png'), Buffer.from(shot.data, 'base64'));
    };
    const login = async index => {
      await click('#authButton');
      await input('#authEmail', users[index].email);
      await input('#authPassword', 'isolated-password');
      await click('#authSubmit');
      await waitText('#authButton', /내 계정/);
      await click('[data-close="authModal"]');
    };
    const logout = async () => {
      await click('#authButton');
      await click('#signOut');
      await waitText('#authButton', /로그인/);
      await click('[data-close="authModal"]');
    };
    const attachPhoto = async (selector, name) => {
      const { root } = await command('DOM.getDocument');
      const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector });
      assert.ok(nodeId);
      await command('DOM.setFileInputFiles', { nodeId, files: [resolve('public/assets/daylog/' + name + '.webp')] });
    };
    for (const method of ['Page.enable','Runtime.enable','Network.enable','DOM.enable']) await command(method);
    await command('Network.setCacheDisabled', { cacheDisabled: true });
    await verify({ checks:{wait, visible, text, waitFor, waitText, click, input, navigate, resize, checkWidth, screenshot, login, logout, attachPhoto,
      command, evaluate, errors}, origin, query, ids, users, fixtures, flags });

  } finally {
    ws?.close();
    chrome.kill();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await db.close();
  }
}
