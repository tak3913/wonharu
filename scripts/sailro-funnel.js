// 코스별 퍼널 확인: npm run funnel
//  - 기본: Supabase 뷰 sailro_course_funnel (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 필요, 20261210 SQL 적용 후)
//  - 로컬 기록 파일: npm run funnel -- --file  (.runtime/sailro-events.ndjson)
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { EVENTS_FILE, funnel } from '../lib/sailro-events.js';
import { serviceClient } from '../lib/supabase.js';

const columns = [['course_id', '코스'], ['viewed', '열람'], ['saved_with_date', '날짜 저장'], ['shared', '공유한 사람'], ['share_links', '공유 링크'], ['shared_link_opened', '링크 열림'], ['trip_started', '출발'], ['photo_visitors', '사진 방문'], ['trip_completed', '완료'], ['journals_published', '일지 공개'], ['surveyed', '설문 응답']];
async function rows() {
  if (process.argv.includes('--file')) {
    const text = await readFile(EVENTS_FILE, 'utf8').catch(() => '');
    return funnel(text.split('\n').filter(Boolean).map(line => JSON.parse(line)));
  }
  const client = serviceClient();
  if (!client) throw new Error('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요합니다. 로컬 기록은 --file 옵션으로 보세요.');
  const { data, error } = await client.from('sailro_course_funnel').select('*').order('viewed', { ascending: false });
  if (error) throw new Error('퍼널 뷰를 읽지 못했습니다(20261210_sailro_events.sql 적용 여부 확인): ' + error.message);
  return data;
}
try {
  const data = await rows();
  if (!data.length) console.log('아직 기록이 없습니다.');
  else console.table(data.map(row => Object.fromEntries(columns.map(([key, label]) => [label, row[key]]))));
} catch (error) { console.error(error.message); process.exitCode = 1; }
