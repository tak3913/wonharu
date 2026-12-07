import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { neighborhoods } from '../lib/sailro-flags.js';
import { matchesEventArea } from '../public/js/wonharu/events.js';

test('이번 주 행사는 세일로 지역 묶음, 주소, 행사 장소로 찾는다', () => {
  const areas = neighborhoods();
  const forest = { area: '서울', address: '서울 성동구 왕십리로', place: '서울숲 갤러리' };
  const mangwon = { area: '서울', place: '망원시장' };
  assert.equal(matchesEventArea(forest, '성수', areas), true);
  assert.equal(matchesEventArea(forest, '성수동', areas), true);
  assert.equal(matchesEventArea(forest, '성동 구', areas), true);
  assert.equal(matchesEventArea(forest, '망원', areas), false);
  assert.equal(matchesEventArea(mangwon, '연남·망원', areas), true);
  assert.equal(matchesEventArea(mangwon, '연남', areas), false);
  assert.equal(matchesEventArea(mangwon, '', areas), true);
});

test('인기 많은 하루는 공개 기록에 반응한 다른 사용자를 중복 없이 센다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table public.wonharu_days (id uuid primary key, owner uuid, visibility text, created_at timestamptz);
      create table public.wonharu_reactions (owner uuid, day_key text, kind text, primary key (owner, day_key, kind));
      grant select on public.wonharu_days, public.wonharu_reactions to service_role;
    `);
    const migration = await readFile(new URL('../supabase/migrations/20261218_wonharu_popular.sql', import.meta.url), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    const owner = '20000000-0000-4000-8000-000000000000';
    const reader = '20000000-0000-4000-8000-000000000001';
    const other = '20000000-0000-4000-8000-000000000002';
    const [popular, recent, privateDay, selfOnly] = [0, 1, 2, 3].map(i => '10000000-0000-4000-8000-00000000000' + i);
    await db.query(`insert into public.wonharu_days values
      ($1,$5,'public','2026-12-01'), ($2,$5,'public','2026-12-07'),
      ($3,$5,'private','2026-12-07'), ($4,$5,'public','2026-12-07')`, [popular, recent, privateDay, selfOnly, owner]);
    await db.query(`insert into public.wonharu_reactions values
      ($1,$4,'like'), ($1,$4,'bookmark'), ($2,$4,'like'), ($3,$4,'like'), ($1,$5,'like'),
      ($1,$6,'like'), ($2,$6,'like'), ($3,$7,'like')`, [reader, other, owner, popular, recent, privateDay, selfOnly]);
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.wonharu_popular_days()'), /permission denied/);
    await db.exec('reset role; set role service_role');
    const result = await db.query("select day->>'id' as id, interest_count from public.wonharu_popular_days()");
    assert.deepEqual(result.rows, [{ id: popular, interest_count: 2 }, { id: recent, interest_count: 1 }]);
  } finally { await db.close(); }
});


test('공유 범위 마이그레이션과 롤백은 숨긴 장소를 공개하지 않는다', async () => {
  const db = new PGlite();
  try {
    await db.exec("create table public.wonharu_days (id integer primary key, visibility text check (visibility in ('private', 'public')))");
    await db.exec("insert into public.wonharu_days values (1, 'public'), (2, 'private')");
    const sql = file => readFile(new URL('../supabase/' + file + '/20261221_wonharu_sharing.sql', import.meta.url), 'utf8');
    await db.exec(await sql('migrations'));
    assert.deepEqual((await db.query('select hide_location from public.wonharu_days where id = 1')).rows, [{ hide_location: false }]);
    await db.exec("insert into public.wonharu_days values (3, 'unlisted', false), (4, 'public', true)");
    await db.exec(await sql('rollback'));
    assert.deepEqual((await db.query('select visibility from public.wonharu_days order by id')).rows.map(row => row.visibility),
      ['public', 'private', 'private', 'private']);
  } finally { await db.close(); }
});
