import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const site = 'https://duck-calender.vercel.app';
const root = new URL(process.env.SUPABASE_URL);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const [folder, prior] = process.argv.slice(2);
assert(folder && prior && key);
const directory = resolve(folder);
if (!directory.startsWith(resolve('backups') + '/')) throw new Error('Select a new directory inside backups/');
process.umask(0o077);
const config = await fetch(site + '/api/auth/config', { redirect: 'error', signal: AbortSignal.timeout(15000) });
assert.equal(config.status, 200);
assert.equal(new URL((await config.json()).url).origin, root.origin, 'Vercel Supabase project mismatch');
const client = createClient(root.origin, key, { auth: { persistSession: false, autoRefreshToken: false } });
const headers = { apikey: key, Authorization: 'Bearer ' + key };
const start = new Date().toISOString();
await mkdir(directory, { mode: 0o700 });
await mkdir(join(directory, 'objects'), { mode: 0o700 });

function data(result, operation) {
  if (result.error) throw new Error(operation + ': ' + (result.error.code || result.error.statusCode || result.error.name));
  return result.data;
}
const sha = value => createHash('sha256').update(value).digest('hex');
const write = async (file, value) => {
  const path = join(directory, file);
  await writeFile(path, value, { flag: 'wx', mode: 0o600 });
  const stored = await readFile(path);
  assert.equal(sha(stored), sha(value));
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  return sha(stored);
};
const json = value => JSON.stringify(value);
const baseline = JSON.parse(await readFile(prior, 'utf8'));
const api = await fetch(new URL('/rest/v1/', root), { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
assert.equal(api.status, 200);
const spec = await api.json();
await write('rest-interface.json', json(spec));
const apiTables = Object.keys(spec.paths || {}).filter(path => /^\/[a-z_][a-z0-9_]*$/.test(path) && spec.paths[path].get).map(path => path.slice(1));
const tables = [...new Set([...Object.keys(baseline.data), ...apiTables])].sort();
const datasets = {};
const unavailable = {};
for (const name of tables) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('Unexpected relation name');
  const query = new URL('/rest/v1/' + name, root);
  const primary = Object.entries(spec.definitions?.[name]?.properties ?? {})
    .filter(([, info]) => info.description?.includes('<pk/>')).map(([column]) => column);
  const rows = [];
  let expected;
  for (let offset = 0; ; offset = rows.length) {
    query.search = new URLSearchParams({ select: '*', offset: String(offset), limit: '500' });
    if (primary.length) query.searchParams.set('order', primary.map(column => column + '.asc').join(','));
    const response = await fetch(query, {
      headers: { ...headers, Prefer: 'count=exact' }, redirect: 'error', signal: AbortSignal.timeout(20000),
    });
    const body = await response.json();
    if (!response.ok) {
      unavailable[name] = { status: response.status, code: body.code };
      break;
    }
    const total = Number(response.headers.get('content-range')?.split('/').at(-1) ?? NaN);
    if (!Number.isSafeInteger(total) || (expected !== undefined && total !== expected)) throw new Error('Unstable count: ' + name);
    expected = total;
    rows.push(...body);
    if (rows.length >= total) {
      assert.equal(rows.length, total);
      datasets[name] = rows;
      break;
    }
    if (!body.length || !primary.length) throw new Error('Cannot page deterministically: ' + name);
  }
}
const datasetText = json(datasets);
const rowsHash = await write('public-api-data.json', datasetText);
const users = [];
for (let page = 1; ; page++) {
  const result = data(await client.auth.admin.listUsers({ page, perPage: 100 }), 'list auth users');
  users.push(...result.users);
  if (result.users.length < 100) break;
}
assert.equal(new Set(users.map(user => user.id)).size, users.length);
const usersHash = await write('auth-admin-profiles.json', json(users));
const buckets = data(await client.storage.listBuckets(), 'list buckets');
const objects = [];
for (const bucket of buckets) {
  const storage = client.storage.from(bucket.id);
  const walk = async prefix => {
    for (let offset = 0; ; offset += 100) {
      const entries = data(await storage.list(prefix, { offset, limit: 100, sortBy: { column: 'name', order: 'asc' } }), 'list objects');
      for (const entry of entries) {
        const path = prefix ? prefix + '/' + entry.name : entry.name;
        if (entry.id == null) {
          await walk(path);
          continue;
        }
        const body = Buffer.from(await data(await storage.download(path), 'download object').arrayBuffer());
        const file = 'objects/' + sha(bucket.id + '/' + path) + '.bin';
        const digest = await write(file, body);
        objects.push({ bucket: bucket.id, path, entry, file, bytes: body.length, sha256: digest });
      }
      if (entries.length < 100) break;
    }
  };
  await walk('');
}
assert.equal(new Set(objects.map(object => object.file)).size, objects.length);
const storageHash = await write('storage-manifest.json', json({ buckets, objects }));
const summary = { createdAt: start, completedAt: new Date().toISOString(), supabaseHost: root.hostname, site,
  scope: 'API recovery copy only. No SQL catalog, roles, RLS, migration history, password hashes or sessions.',
  counts: Object.fromEntries(Object.entries(datasets).map(([name, rows]) => [name, rows.length])), unavailable,
  authAdminProfiles: users.length, bucketCounts: buckets.map(({ id, public: open }) =>
    ({ id, public: open, objects: objects.filter(object => object.bucket === id).length })),
  checksums: { rowsHash, usersHash, storageHash },
};
await write('manifest.json', json(summary));
console.log(JSON.stringify(summary, null, 2));
