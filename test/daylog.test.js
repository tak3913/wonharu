import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { PGlite } from '@electric-sql/pglite';
import { categories, regions } from '../lib/daylog-catalog.js';
import { safeReturnPath } from '../public/js/auth-client.js';

test('코스 일정은 기존 날짜별 행사와 공존하고 계정별로 분리된다', async () => {
  const source = await readFile(new URL('../public/js/calendar-store.js', import.meta.url), 'utf8');
  const date = '2026-12-05';
  const key = 'duck-calendar:saved-events:v1';
  const previous = { id: 'PF123456', title: '공연', kind: 'performance' };
  const values = new Map([[key, JSON.stringify({ [date]: [previous] })]]);
  const window = {};
  const localStorage = { getItem: name => values.get(name), setItem: (name, value) => values.set(name, value) };
  runInNewContext(source, { window, localStorage });
  const calendar = window.daylogCalendar;
  const course = { id: 'course:seongsu-slow-day', kind: 'course', title: '성수' };
  assert.equal(calendar.keyFor(null), key);
  assert.equal(calendar.add(key, date, course), true);
  assert.equal(calendar.add(key, date, course), false);
  assert.deepEqual(JSON.parse(values.get(key))[date], [previous, course]);
  assert.equal(calendar.add(calendar.keyFor('user-a'), date, course), true);
  calendar.remove(key, date, course.id);
  assert.deepEqual(JSON.parse(values.get(key))[date], [previous]);
  assert.deepEqual(JSON.parse(values.get(calendar.keyFor('user-a')))[date], [course]);
  localStorage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => calendar.add(key, date, course), /quota/);
  assert.deepEqual(JSON.parse(values.get(key))[date], [previous]);
});

test('DAYLOG OAuth 복귀는 내부 코스 경로와 필터를 유지한다', () => {
  const origin = 'https://daylog.example';
  for (const path of ['/discover?region=seongsu', '/courses/seongsu-slow-day', '/my-log', '/calendar?date=2026-12-05']) {
    assert.equal(safeReturnPath(origin + path, origin), path);
  }
  for (const path of ['https://another.example/discover', '//another.example/my-log', '/courses/unknown/path']) {
    assert.equal(safeReturnPath(path, origin), '/');
  }
});

test('DAYLOG 마이그레이션은 게시 내용만 공개하고 계정별 반응을 격리한다', async () => {
  const db = await PGlite.create();
  const migration = await readFile(new URL('../supabase/migrations/20261201_daylog_courses.sql', import.meta.url), 'utf8');
  const first = 'aaaaaaaa-0000-4000-a000-000000000001';
  const second = 'aaaaaaaa-0000-4000-a000-000000000002';
  const live = 'aaaaaaaa-0000-4000-a000-000000000011';
  const draft = 'aaaaaaaa-0000-4000-a000-000000000012';
  const future = 'aaaaaaaa-0000-4000-a000-000000000013';
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to anon, authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.venues(id uuid primary key);
      insert into auth.users values ('${first}'), ('${second}');`);
    await db.exec(migration);
    const seededRegions = await db.query('select id, name, kind, parent_id from public.regions order by id');
    assert.deepEqual(seededRegions.rows, regions.map(item => ({ id: item.id, name: item.name, kind: item.type, parent_id: item.parent ?? null }))
      .sort((a, b) => a.id < b.id ? -1 : 1));
    assert.equal((await db.query('select count(*)::int as count from public.course_categories')).rows[0].count, categories.length);
    await db.exec(`insert into public.courses(id, slug, region_id, author_id, author_display_name, title, description, published_at) values
      ('${live}', 'published', 'seongsu', '${first}', 'writer', 'public', 'public', now()),
      ('${draft}', 'draft', 'seongsu', '${first}', 'writer', 'draft', 'draft', null),
      ('${future}', 'future', 'seongsu', '${first}', 'writer', 'future', 'future', now() + interval '1 day');
      insert into public.places(id, region_id, name, kind) values
        ('aaaaaaaa-0000-4000-a000-000000000021', 'seongsu', 'public place', 'cafe'),
        ('aaaaaaaa-0000-4000-a000-000000000022', 'seongsu', 'draft place', 'cafe');
      insert into public.course_stops(course_id,position,place_id) values
        ('${live}',1,'aaaaaaaa-0000-4000-a000-000000000021'),
        ('${draft}',1,'aaaaaaaa-0000-4000-a000-000000000022');
      insert into public.course_category_links values ('${live}','date'), ('${draft}','date');
      set role anon;`);
    assert.deepEqual((await db.query('select slug from public.courses')).rows, [{ slug: 'published' }]);
    assert.deepEqual((await db.query('select name from public.places')).rows, [{ name: 'public place' }]);
    assert.deepEqual((await db.query('select course_id from public.course_category_links')).rows, [{ course_id: live }]);
    await assert.rejects(db.query('select author_id from public.courses'), error => error.code === '42501');
    await assert.rejects(db.query('select * from public.course_likes'), error => error.code === '42501');
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${first}';`);
    for (const table of ['course_likes', 'course_bookmarks']) {
      await db.query(`insert into public.${table} (course_id) values ($1)`, [live]);
      await assert.rejects(db.query(`insert into public.${table} (course_id) values ($1)`, [draft]), error => error.code === '42501');
      await assert.rejects(db.query(`insert into public.${table} (course_id, user_id) values ($1, $2)`, [live, second]), error => error.code === '42501');
    }
    await db.exec(`set request.jwt.claim.sub = '${second}';`);
    for (const table of ['course_likes', 'course_bookmarks']) {
      assert.deepEqual((await db.query(`delete from public.${table} returning user_id`)).rows, []);
      assert.deepEqual((await db.query(`select user_id from public.${table}`)).rows, []);
    }
    await db.exec(`set request.jwt.claim.sub = '${first}';`);
    assert.deepEqual((await db.query('delete from public.course_bookmarks returning user_id')).rows, [{ user_id: first }]);
  } finally { await db.close(); }
});
