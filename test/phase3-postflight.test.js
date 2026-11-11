import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

test('승인된 SQL을 임시 DB에 적용한 뒤 사후 권한 게이트가 모두 통과한다', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.role() returns text language sql stable as $$ select current_user::text $$;
      create role anon; create role authenticated; create role service_role bypassrls;
      grant usage on schema auth to anon, authenticated, service_role;`);
    for (const name of ['20261109_seoul_events.sql', '20261110_metropolitan_events.sql',
      '20261110_performance_category_draft.sql', '20261110_kopis_ingestion_rpc.sql']) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8'));
    }
    const result = await db.query(await readFile(new URL('../supabase/postflight_phase3_c2.sql', import.meta.url), 'utf8'));
    assert.equal(result.rows.length, 8);
    assert.deepEqual(result.rows.filter(row => !row.passed), []);
  } finally { await db.close(); }
});
