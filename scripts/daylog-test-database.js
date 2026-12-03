import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrations = ['20261201_daylog_courses.sql', '20261202_daylog_authoring.sql'];

export async function isolatedDatabase({ voyages = false, community = false, operations = false, members = false, photoVisits = false, storyCourses = false } = {}) {
  const db = await PGlite.create();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}')
    $$;
    create table public.event_admins(user_id uuid primary key);
    insert into public.event_admins values ('aaaaaaaa-0000-4000-a000-000000000001');
    create function public.is_seoul_event_admin() returns boolean language sql stable security definer set search_path = '' as $$
      select exists(select 1 from public.event_admins where user_id = auth.uid())
    $$;
    create table public.venues(id uuid primary key);
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets(id), name text, primary key(bucket_id, name));
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant select, insert, delete on storage.objects to anon, authenticated, service_role;
    insert into auth.users values ('aaaaaaaa-0000-4000-a000-000000000001'), ('aaaaaaaa-0000-4000-a000-000000000002');
  `);
  if (storyCourses) photoVisits = true;
  if (photoVisits) members = true;
  for (const file of [...migrations, ...(voyages || community || operations || members ? ['20261203_daylog_voyages.sql'] : []), ...(community || operations || members ? ['20261204_daylog_community.sql'] : []), ...(operations || members ? ['20261205_daylog_operations.sql'] : []), ...(members ? ['20261206_daylog_members.sql'] : []), ...(photoVisits ? ['20261207_daylog_photo_visits.sql'] : []), ...(storyCourses ? ['20261208_daylog_course_story.sql'] : []), ...(photoVisits ? ['20261209_daylog_photo_retry.sql'] : [])]) await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
  return db;
}

