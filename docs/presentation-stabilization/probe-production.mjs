import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const site = new URL(process.env.DAYLOG_LIVE_ORIGIN || 'https://duck-calender.vercel.app');
const database = process.env.SUPABASE_URL && new URL(process.env.SUPABASE_URL);
const anon = process.env.SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function read(origin, path, headers) {
  const response = await fetch(new URL(path, origin), { headers, signal: AbortSignal.timeout(12000), redirect: 'error' });
  const body = await response.arrayBuffer();
  const json = response.headers.get('content-type')?.includes('json') ? JSON.parse(new TextDecoder().decode(body)) : null;
  return { status: response.status, body: Buffer.from(body), json };
}

const hash = value => createHash('sha256').update(value).digest('hex');
const get = (path, summarize) => async () => {
  const result = await read(site, path);
  return { path, status: result.status, ...await summarize?.(result) };
};
const check = (name, path, key, summarize) => async () => {
  const result = await read(database, path, { apikey: key, Authorization: 'Bearer ' + key });
  return { name, status: result.status, code: result.json?.code, ...summarize?.(result.json) };
};
const healthSlug = '00000000-0000-4000-8000-000000000000';
const probes = [
  get('/api/daylog/courses', ({ json }) => ({ count: json?.courses?.length })),
  get('/api/daylog/options', ({ json }) => ({ kakao: Boolean(json?.kakaoMapKey), tiles: Boolean(json?.tiles), routing: json?.routingModes })),
  get('/api/daylog/community/courses/' + healthSlug + '/story'),
  get('/api/daylog/member'),
  get('/api/daylog/admin/overview'),
  ...['app.js','editor.js','story.js','voyage.js'].map(name => get('/js/daylog/' + name, async ({ body }) =>
    ({ matchesLocal: hash(body) === hash(await readFile(new URL('../../public/js/daylog/' + name, import.meta.url))) }))),
];

if (database && anon && service) {
  for (const [name, query] of [
    ['Phase 1 courses', 'courses?select=id,slug&limit=0'],
    ['Phase 2 versions', 'course_versions?select=course_id,snapshot&limit=0'],
    ['Phase 3 voyage and progress', 'voyages?select=id,outcome,course_revision&limit=0'],
    ['Phase 3 photo evidence', 'voyage_photos?select=id,digest,status&limit=0'],
    ['Phase 4 community', 'explorer_profiles?select=public_id,nickname&limit=0'],
    ['Phase 4 community journals', 'voyage_journals?select=published_at&limit=0'],
    ['Phase 5 operating flags', 'daylog_account_flags?select=test_account,restricted_until&limit=0'],
    ['Phase 5 operating settings', 'daylog_settings?select=key,value&limit=0'],
    ['Phase 6 onboarding', 'explorer_profiles?select=onboarded_at&limit=0'],
    ['Phase 7 photo visit', 'voyages?select=visit_policy&limit=0'],
    ['Phase 7 story rating', 'daylog_course_ratings?select=score&limit=0'],
  ]) probes.push(check(name, '/rest/v1/' + query, service));
  probes.push(check('Phase 7 story RPC via anon', '/rest/v1/rpc/daylog_course_story_journals?p_slug=' + healthSlug, anon));
  probes.push(check('Anonymous voyage table', '/rest/v1/voyages?select=id&limit=0', anon));
  for (const name of ['daylog-course-images','daylog-voyage-photos','daylog-explorer-avatars']) {
    probes.push(check(name, '/storage/v1/bucket/' + name, service, json => ({ public: json?.public })));
  }
} else console.log('Supabase REST probes require the server-side Supabase environment.');

const results = await Promise.allSettled(probes.map(probe => probe()));
for (const result of results) {
  console.log(JSON.stringify(result.status === 'fulfilled' ? result.value :
    { error: result.reason.name, code: result.reason.cause?.code }));
}
if (results.some(result => result.status === 'rejected')) process.exitCode = 1;
