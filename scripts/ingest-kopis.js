#!/usr/bin/env node
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { createKopisSource } from '../lib/ingestion/kopis-source.js';
import { runKopisIngestion } from '../lib/ingestion/kopis-runner.js';
import { createIngestionStore } from '../lib/ingestion/supabase-store.js';
import { acquireIngestionLock } from '../lib/ingestion/run-lock.js';
import path from 'node:path';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? null : process.argv[index + 1];
}

async function main() {
  const mode = argument('--mode') || 'manual';
  if (!['manual', 'incremental', 'revalidate'].includes(mode)) throw new Error('수집 모드는 manual, incremental, revalidate 중 하나여야 합니다.');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const start = mode === 'incremental' ? today : argument('--start');
  const end = mode === 'incremental'
    ? new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10)
    : argument('--end');
  if (!start || !end) throw new Error('사용법: npm run ingest:kopis -- --start YYYY-MM-DD --end YYYY-MM-DD [--trial --ids PF1,PF2 --limit 2 --max-pages 2]');
  if (mode === 'incremental' && (process.argv.includes('--start') || process.argv.includes('--end'))) throw new Error('증분 수집은 날짜를 자동으로 정합니다.');
  const trialMode = process.argv.includes('--trial');
  if (!trialMode && ['--ids', '--limit', '--max-pages'].some(flag => process.argv.includes(flag))) {
    throw new Error('시험 수집 제한 옵션에는 --trial이 필요합니다.');
  }
  const trial = trialMode ? {
    ids: argument('--ids')?.split(',').map(id => id.trim()),
    maxItems: Number(argument('--limit')),
    maxPages: Number(argument('--max-pages')),
  } : null;
  const dryRun = !process.argv.includes('--write');
  const maxPages = process.argv.includes('--pages') ? Number(argument('--pages')) : 200;
  const rows = process.argv.includes('--rows') ? Number(argument('--rows')) : 100;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 200
    || !Number.isInteger(rows) || rows < 1 || rows > 100) throw new Error('목록 페이지 또는 행 상한이 올바르지 않습니다.');
  if (!dryRun && (process.env.KOPIS_INGESTION_WRITE_ENABLED !== 'true'
    || process.env.KOPIS_POSTFLIGHT_CONFIRMED !== 'true')) {
    throw new Error('DB 저장은 사후 점검과 별도 승인 후에만 활성화할 수 있습니다.');
  }
  if (!dryRun && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('DB 저장에는 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.');
  }
  if (!dryRun && !trialMode && process.env.KOPIS_FULL_INGESTION_WRITE_ENABLED !== 'true') {
    throw new Error('전체 기간 DB 저장은 별도 활성화가 필요합니다.');
  }
  const categoriesPath = argument('--categories');
  const categories = categoriesPath ? JSON.parse(await readFile(categoriesPath, 'utf8')) : {};
  const source = createKopisSource({ key: process.env.KOPIS_API_KEY });
  const store = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createIngestionStore({ url: process.env.SUPABASE_URL, serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY })
    : null;
  const release = dryRun ? null : await acquireIngestionLock(path.resolve('.runtime/kopis-ingestion.lock'));
  let result;
  try { result = await runKopisIngestion({ source, start, end, categories, store, dryRun, trial, maxPages, rows }); }
  finally { if (release) await release(); }
  const { items, ...summary } = result;
  console.log(JSON.stringify({ mode, ...summary }, null, 2));
}

main().catch(error => {
  const safe = new Set(['KOPIS_API_KEY가 필요합니다.', 'SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.']);
  console.error(safe.has(error.message) || error.message?.startsWith('사용법:')
    || error.message?.startsWith('DB 저장') || error.message?.startsWith('날짜는')
    || error.message?.startsWith('종료일') || error.message?.startsWith('유효하지 않은')
    || error.message?.startsWith('시험 수집') || error.message?.startsWith('전체 기간')
    || error.message?.startsWith('수집 모드') || error.message?.startsWith('증분 수집')
    || error.message?.startsWith('목록 페이지') || error.message?.startsWith('다른 수집')
    ? error.message : '수집 명령을 완료하지 못했습니다. 입력 파일과 연결 상태를 확인하세요.');
  process.exitCode = 1;
});
