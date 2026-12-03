#!/usr/bin/env node
// Restore test for a DAYLOG production logical backup (backups/*.json, made from the Supabase SQL editor).
//
//   node scripts/restore-daylog-backup.js backups/daylog-prod-backup-YYYYMMDD.json [--migrate | --presentation] [--sql out.sql]
//
// 1. Rebuilds the production public schema (functions, tables, constraints, indexes, triggers, RLS policies,
//    grants) in an in-memory PGlite database from the backup, loads every row, and compares it with the backup.
// 2. --migrate: applies the Phase 5 and Phase 6 migrations on top of the restored production data, checks that
//    existing users, admins, events and DAYLOG tables are intact, then runs both rollbacks and checks that the
//    schema and data return exactly to the backup state.
// 3. --sql: writes a data-only restore script (insert ... on conflict do nothing) for the real database.
// Nothing here connects to Supabase. The backup holds personal data: keep it out of Git (backups/ is ignored).
import { readFile, writeFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const [file, ...flags] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/restore-daylog-backup.js <backup.json> [--migrate | --presentation] [--sql out.sql]'); process.exit(2); }
const backup = JSON.parse(await readFile(file, 'utf8'));
const ident = name => '"' + name.replaceAll('"', '""') + '"';
const typeOf = column => column.type === 'ARRAY' ? column.udt.slice(1) + '[]' : column.type === 'USER-DEFINED' ? column.udt : column.type;
const tables = Object.keys(backup.data).sort();
const log = (...args) => console.log(...args);

async function rebuild() {
  const db = await PGlite.create({ extensions: { uuid_ossp, pgcrypto } });
  await db.exec(`
    create extension if not exists "uuid-ossp"; create extension if not exists pgcrypto;
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create schema extensions;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}') $$;
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[], owner uuid, created_at timestamptz, updated_at timestamptz);
    create table storage.objects(id uuid default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, metadata jsonb, created_at timestamptz default now(), primary key(bucket_id, name));
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    create function storage.filename(name text) returns text language sql immutable as $$ select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)] $$;
    create function storage.extension(name text) returns text language sql immutable as $$ select reverse(split_part(reverse(name), '.', 1)) $$;
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
    grant select, insert, update, delete on storage.objects, storage.buckets to anon, authenticated, service_role;
    set check_function_bodies = off;
  `);
  await db.query(`insert into auth.users select id, email, raw_user_meta_data, created_at from json_populate_recordset(null::auth.users, $1)`, [JSON.stringify(backup.auth.users)]);
  await db.query(`insert into storage.buckets select * from json_populate_recordset(null::storage.buckets, $1)`, [JSON.stringify(backup.storage.buckets)]);
  if (backup.storage.objects.length) await db.query(`insert into storage.objects(bucket_id,name,owner,metadata,created_at) select bucket_id,name,owner,metadata,created_at from json_populate_recordset(null::storage.objects, $1)`, [JSON.stringify(backup.storage.objects)]);

  // Tables first (without defaults), then functions, then defaults, so neither side needs the other.
  const byTable = Map.groupBy(backup.schema.columns, column => column.t);
  for (const [table, columns] of byTable) {
    await db.exec(`create table public.${ident(table)} (${columns.sort((a, b) => a.pos - b.pos).map(c => `${ident(c.c)} ${typeOf(c)}${c.null === 'NO' ? ' not null' : ''}`).join(', ')})`);
  }
  for (const fn of backup.schema.functions) await db.exec(fn.def);
  for (const column of backup.schema.columns) if (column.default) await db.exec(`alter table public.${ident(column.t)} alter column ${ident(column.c)} set default ${column.default}`);
  const rank = def => def.startsWith('PRIMARY KEY') ? 0 : def.startsWith('UNIQUE') ? 1 : def.startsWith('CHECK') ? 2 : 3;
  const constraintNames = new Set();
  for (const c of [...backup.schema.constraints].sort((a, b) => rank(a.def) - rank(b.def))) {
    constraintNames.add(c.name);
    await db.exec(`alter table ${c.t.includes('.') ? c.t : 'public.' + ident(c.t)} add constraint ${ident(c.name)} ${c.def}${c.def.startsWith('FOREIGN KEY') ? ' not valid' : ''}`);
  }
  for (const index of backup.schema.indexes) {
    const name = index.def.match(/INDEX (\S+) ON/)[1];
    if (!constraintNames.has(name)) await db.exec(index.def);
  }
  // Data: triggers and foreign keys are skipped while loading, exactly like a pg_restore of data.
  await db.exec(`set session_replication_role = replica`);
  for (const table of tables) {
    if (backup.data[table].length) await db.query(`insert into public.${ident(table)} select * from json_populate_recordset(null::public.${ident(table)}, $1)`, [JSON.stringify(backup.data[table])]);
  }
  await db.exec(`set session_replication_role = origin`);
  for (const c of backup.schema.constraints) if (c.def.startsWith('FOREIGN KEY')) await db.exec(`alter table ${c.t.includes('.') ? c.t : 'public.' + ident(c.t)} validate constraint ${ident(c.name)}`);
  for (const trigger of backup.schema.triggers) if (!/^(storage|realtime)\./.test(trigger.t)) await db.exec(trigger.def);
  for (const table of backup.schema.tableAcl) {
    if (table.rls) await db.exec(`alter table public.${ident(table.t)} enable row level security`);
    for (const entry of (table.acl || '').replace(/[{}]/g, '').split(',').filter(Boolean)) {
      const [role, rights] = entry.split('=');
      const privileges = { a: 'insert', r: 'select', w: 'update', d: 'delete', D: 'truncate', x: 'references', t: 'trigger' };
      const list = [...rights.split('/')[0]].map(code => privileges[code]).filter(Boolean);
      if (['anon', 'authenticated', 'service_role'].includes(role) && list.length) await db.exec(`grant ${list.join(',')} on public.${ident(table.t)} to ${role}`);
    }
  }
  for (const policy of backup.schema.policies) {
    const target = policy.schemaname + '.' + ident(policy.tablename);
    await db.exec(`create policy ${ident(policy.policyname)} on ${target} as ${policy.permissive} for ${policy.cmd} to ${(Array.isArray(policy.roles) ? policy.roles : String(policy.roles).replace(/[{}]/g, '').split(',')).join(', ')}`
      + (policy.qual ? ` using (${policy.qual})` : '') + (policy.with_check ? ` with check (${policy.with_check})` : ''));
  }
  for (const fn of backup.schema.functions) {
    const signature = `public.${ident(fn.name)}(${fn.args})`;
    await db.exec(`revoke all on function ${signature} from public`);
    for (const entry of (fn.acl || '{=X/postgres}').replace(/[{}]/g, '').split(',')) {
      const role = entry.split('=')[0];
      if (entry.includes('=X') && ['anon', 'authenticated', 'service_role'].includes(role)) await db.exec(`grant execute on function ${signature} to ${role}`);
      if (entry.startsWith('=X')) await db.exec(`grant execute on function ${signature} to public`);
    }
  }
  await db.exec(`set check_function_bodies = on`);
  return db;
}

const canonical = rows => rows.map(row => JSON.stringify(Object.keys(row).sort().map(key => [key, row[key]]))).sort();
async function dataDiff(db) {
  const problems = [];
  for (const table of tables) {
    const { rows } = await db.query(`select coalesce(json_agg(x), '[]') as r from public.${ident(table)} x`);
    const [restored, original] = [canonical(rows[0].r), canonical(backup.data[table])];
    if (restored.length !== original.length || restored.some((row, i) => row !== original[i])) problems.push(`${table}: ${restored.length}/${original.length} rows differ`);
  }
  return problems;
}
async function fingerprint(db) {
  const q = async sql => (await db.query(sql)).rows.map(row => Object.values(row).join('|')).sort();
  return {
    columns: await q(`select table_name, column_name, data_type, is_nullable, coalesce(column_default,'') from information_schema.columns where table_schema='public'`),
    functions: await q(`select p.proname, pg_get_function_identity_arguments(p.oid), md5(pg_get_functiondef(p.oid)), coalesce(p.proacl::text,'') from pg_proc p where p.pronamespace='public'::regnamespace`),
    constraints: await q(`select conrelid::regclass::text, conname, pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace`),
    indexes: await q(`select indexdef from pg_indexes where schemaname='public'`),
    policies: await q(`select schemaname, tablename, policyname, cmd, coalesce(qual,''), coalesce(with_check,'') from pg_policies where schemaname in ('public','storage')`),
    triggers: await q(`select tgrelid::regclass::text, tgname from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'storage.%'`),
    grants: await q(`select relname, coalesce(relacl::text,''), relrowsecurity::text from pg_class where relnamespace='public'::regnamespace and relkind='r'`),
  };
}
const compare = (a, b) => Object.keys(a).flatMap(key => {
  const extra = b[key].filter(x => !a[key].includes(x)), missing = a[key].filter(x => !b[key].includes(x));
  return extra.length || missing.length ? [`${key}: +${extra.length} -${missing.length} ${JSON.stringify({ extra: extra.slice(0, 3), missing: missing.slice(0, 3) }).slice(0, 400)}`] : [];
});

let failed = false;
const db = await rebuild();
const counts = Object.fromEntries(await Promise.all(tables.map(async t => [t, Number((await db.query(`select count(*) n from public.${ident(t)}`)).rows[0].n)])));
const diff = await dataDiff(db);
log(`restore: ${tables.length} tables, ${Object.values(counts).reduce((a, b) => a + b, 0)} rows, ${backup.schema.functions.length} functions, ${backup.schema.policies.length} policies, ${backup.auth.users.length} auth users`);
log(diff.length ? 'data: DIFFERENT\n  ' + diff.join('\n  ') : 'data: identical to backup');
failed ||= diff.length > 0;

if (flags.some(flag => flag === '--migrate' || flag === '--presentation')) {
  const before = await fingerprint(db);
  const migration = name => readFile(new URL('../supabase/' + name, import.meta.url), 'utf8');
  await db.exec(await migration('migrations/20261205_daylog_operations.sql'));
  await db.exec(await migration('migrations/20261206_daylog_members.sql'));
  const after = (await db.query(`select
    (select count(*) from auth.users) users, (select count(*) from public.event_admins) admins, (select count(*) from public.events) events,
    (select count(*) from public.venues) venues, (select count(*) from public.explorer_profiles) profiles,
    (select count(*) from public.explorer_profiles where onboarded_at is null) not_onboarded,
    (select count(*) from public.user_boats) boats, (select count(*) from public.courses) courses`)).rows[0];
  log('after Phase 5+6:', JSON.stringify(after));
  const users = backup.auth.users.length;
  const intact = Number(after.users) === users && Number(after.admins) === counts.event_admins && Number(after.events) === counts.events
    && Number(after.venues) === counts.venues && Number(after.boats) === counts.user_boats && Number(after.not_onboarded) === 0 && Number(after.profiles) >= counts.explorer_profiles;
  log(intact ? 'migrate: existing users, admins, events, venues and boats intact; every existing user is marked onboarded' : 'migrate: UNEXPECTED CHANGE');
  failed ||= !intact;
  if (flags.includes('--presentation')) {
    const snapshots = async () => {
      const preserved = [
        ...tables.map(table => 'public.' + ident(table)),
        'auth.users', 'storage.buckets', 'storage.objects',
      ];
      return Promise.all(preserved.map(async table => {
        const { rows } = await db.query(`select coalesce(json_agg(item), '[]') as data from ${table} item`);
        const data = rows[0].data.map(({ visit_policy, ...row }) => row);
        return JSON.stringify(canonical(data));
      }));
    };
    const baseline = JSON.stringify(await snapshots());
    const files = ['20261207_daylog_photo_visits.sql', '20261208_daylog_course_story.sql', '20261209_daylog_photo_retry.sql'];
    const apply = async (directory, names) => {
      for (const name of names) await db.exec(await migration(directory + '/' + name));
    };
    await apply('migrations', files);
    const forward = baseline === JSON.stringify(await snapshots());
    await apply('rollback', files.toReversed());
    const rollback = baseline === JSON.stringify(await snapshots());
    await apply('migrations', files);
    const reapplied = baseline === JSON.stringify(await snapshots());
    log('Phase B preserved rows:', JSON.stringify({ forward, rollback, reapplied }));
    failed ||= !forward || !rollback || !reapplied;
  } else {
    await db.exec(await migration('rollback/20261206_daylog_members_rollback.sql'));
    await db.exec(await migration('rollback/20261205_daylog_operations_rollback.sql'));
    const schemaDiff = compare(before, await fingerprint(db));
    const rollbackData = await dataDiff(db);
    log(schemaDiff.length ? 'rollback schema: DIFFERENT\n  ' + schemaDiff.join('\n  ') : 'rollback schema: identical to backup');
    log(rollbackData.length ? 'rollback data: DIFFERENT\n  ' + rollbackData.join('\n  ') : 'rollback data: identical to backup');
    failed ||= schemaDiff.length > 0 || rollbackData.length > 0;
  }
}

const sqlIndex = flags.indexOf('--sql');
if (sqlIndex >= 0) {
  const out = flags[sqlIndex + 1];
  const lines = ['-- DAYLOG data-only restore generated from ' + file.split('/').pop(), '-- Run in the SQL editor only after the schema is back to the backup state (rollbacks).',
    '-- Existing rows are kept (on conflict do nothing). Auth users are restored by Supabase support/CLI, not here.', 'begin;', 'set local session_replication_role = replica;'];
  for (const table of tables) {
    if (!backup.data[table].length) continue;
    const tag = '$daylog_' + table.replace(/[^a-z_]/g, '') + '$';
    lines.push(`insert into public.${ident(table)} select * from json_populate_recordset(null::public.${ident(table)}, ${tag}${JSON.stringify(backup.data[table])}${tag}::json) on conflict do nothing;`);
  }
  lines.push('commit;');
  await writeFile(out, lines.join('\n') + '\n', { mode: 0o600 });
  log('restore SQL written:', out);
}
await db.close();
process.exitCode = failed ? 1 : 0;
