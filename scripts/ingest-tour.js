#!/usr/bin/env node
// TourAPI 축제·마켓 미리보기: npm run ingest:tour -- [--regions 11,41,28] [--limit 20] [--no-details] [--no-expo]
// 기본은 미리보기(DB 쓰기 없음). --write는 승인된 마이그레이션 적용 후 초안으로만 저장한다.
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTourSource } from '../lib/ingestion/tour-source.js';
import { previewTourEvents } from '../lib/ingestion/tour-runner.js';
import { createTourStore, writeTourPreview } from '../lib/ingestion/tour-store.js';
import { acquireIngestionLock } from '../lib/ingestion/run-lock.js';
import path from 'node:path';

const argument = name => { const index = process.argv.indexOf(name); return index < 0 ? null : process.argv[index + 1]; };

async function main() {
  const write = process.argv.includes('--write');
  if (write && process.env.TOURAPI_INGESTION_WRITE_ENABLED !== 'true') throw new Error('DB 저장은 TourAPI 저장 함수 마이그레이션 적용 후 .env에 TOURAPI_INGESTION_WRITE_ENABLED=true를 넣어야 합니다.');
  if (write && !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('DB 저장에는 로컬 .env의 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const regions = (argument('--regions') || '11,41,28').split(',').map(value => value.trim());
  const limit = argument('--limit') ? Number(argument('--limit')) : null;
  if (limit != null && (!Number.isInteger(limit) || limit < 1 || limit > 500)) throw new Error('--limit은 1~500 사이 정수여야 합니다.');
  const source = createTourSource({ key: process.env.TOUR_API_KEY });
  const result = await previewTourEvents({ source, today, regions, limit, withDetails: !process.argv.includes('--no-details'), includeExpo: !process.argv.includes('--no-expo') });
  await mkdir(new URL('../.runtime/', import.meta.url), { recursive: true });
  await writeFile(new URL('../.runtime/tour-preview.json', import.meta.url), JSON.stringify(result, null, 2));
  const { items, ...summary } = result;
  console.log(JSON.stringify(summary, null, 2));
  console.log('상세 결과: .runtime/tour-preview.json');
  if (!write) return;
  const release = await acquireIngestionLock(path.resolve('.runtime/tourapi-ingestion.lock'));
  try {
    const saved = await writeTourPreview({ store: createTourStore({ url: process.env.SUPABASE_URL, serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY }), preview: result });
    const { items: savedItems, ...savedSummary } = saved;
    console.log('초안 저장 결과(모두 draft, 게시 안 됨):', JSON.stringify(savedSummary, null, 2));
  } finally { await release(); }
}

main().catch(error => {
  const safe = ['TOUR_API_KEY가 필요합니다.', '지역 코드는', '--limit', 'DB 저장', '기준일은', 'SUPABASE_URL과', '다른 수집'];
  console.error(safe.some(prefix => error.message?.startsWith(prefix)) ? error.message : '미리보기를 완료하지 못했습니다. 키와 연결 상태를 확인하세요.');
  process.exitCode = 1;
});
