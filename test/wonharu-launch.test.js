import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { decodeEntities } from '../lib/sailro-weekend.js';
import { courseDay } from '../lib/wonharu-courses.js';
import { weekendRange } from '../public/js/calendar-grid.js';
import { endingExhibitions } from '../public/js/wonharu/events.js';
import { durationOf, movementAdvice } from '../public/js/wonharu/model.js';

test('서울숲 추천 코스의 원과 마지막 일정은 18:30에 끝나고 참고 사진은 실제 장소 사진과 구분한다', () => {
  const course = courseDay('seongsu-forest-night-view', '2026-12-07');
  assert.deepEqual(course.range, { start: 720, end: 1110 });
  assert.equal(course.stops.at(-1).end, course.range.end);
  assert.equal(durationOf(course.stops), 390);
  assert.deepEqual(course.stops.map(stop => stop.media?.label || null), [null, '산책 참고 이미지', '카페 참고 이미지', null]);
});

test('서울 기준 토일을 계산하고 진행 중 전시만 종료 가까운 순으로 보여준다', () => {
  const weekend = { from: '2026-12-12', to: '2026-12-13' };
  for (const date of ['2026-12-07', '2026-12-12', '2026-12-13']) assert.deepEqual(weekendRange(date), weekend);
  assert.deepEqual(weekendRange('2027-12-31'), { from: '2028-01-01', to: '2028-01-02' });
  const event = (title, startDate, endDate, category = 'exhibition') => ({ title, startDate, endDate, category });
  const rows = [event('긴 전시', '2026-12-01', '2026-12-23'), event('짧은 전시', '2026-12-01', '2026-12-13'),
    event('미래 전시', '2026-12-09', '2026-12-15'), event('공연', '2026-12-01', '2026-12-09', 'performance')];
  assert.deepEqual(endingExhibitions(rows, '2026-12-07').map(item => item.title), ['짧은 전시', '긴 전시']);
  assert.equal(decodeEntities('전시 &ndash; 겨울 &#x1f31f; &#9999999999; &lt;script&gt;'), '전시 – 겨울 🌟 &#9999999999; <script>');
});

test('앞 일정 종료와 다음 일정 시작의 차이로 이동 시간 여유를 판단한다', () => {
  const visit = { start: 720, transit: { minutes: 20 } };
  assert.equal(movementAdvice({ end: 710 }, visit), '이동에 10분 더 필요해요');
  assert.equal(movementAdvice({ end: 695 }, visit), '이동 20분 · 시간 충분');
  assert.equal(movementAdvice({ end: 690 }, { start: 720 }), '이동 시간 미확인');
});

test('피드 소요 시간은 원 범위와 무관하며 일정이 수정되면 다시 계산된다', async () => {
  const db = new PGlite();
  try {
    await db.exec('create table public.wonharu_days (stops jsonb not null)');
    await db.exec(`insert into public.wonharu_days values ('[{}]'), ('[{"start":720,"end":795},{"start":1050,"end":1110}]')`);
    const sql = await readFile(new URL('../supabase/migrations/20261219_wonharu_feed_duration.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual((await db.query('select duration_minutes from public.wonharu_days order by duration_minutes')).rows,
      [{ duration_minutes: 390 }, { duration_minutes: null }]);
    await db.exec(`update public.wonharu_days set stops = '[{"start":1200,"end":1500}]' where duration_minutes = 390`);
    assert.deepEqual((await db.query('select duration_minutes from public.wonharu_days where duration_minutes <= 360')).rows,
      [{ duration_minutes: 300 }]);
  } finally { await db.close(); }
});
