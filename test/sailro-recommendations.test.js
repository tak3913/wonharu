import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { recommendation, permitsRecommendationDate } from '../lib/sailro-recommendations.js';
import { validWebp } from '../lib/daylog-image.js';
import { releaseCandidates } from '../scripts/prepare-sailro-recommendations.js';

test('추천 코스 여섯 건은 게시 입력과 직접 만든 그래픽 표지를 준비한다', async () => {
  const courses = releaseCandidates();
  assert.equal(new Set(courses.map(course => course.slug)).size, 6);
  for (const candidate of courses) {
    const { slug, draft } = candidate;
    const source = recommendation(slug);
    assert.equal(draft.title, source.title);
    assert.equal(draft.cost, source.budgetPerPerson);
    assert.equal(draft.estimatedMinutes, source.totalDuration);
    assert.deepEqual(draft.stops.map(stop => stop.visitTime), source.stops.map(stop => stop.arriveAt));
    assert.ok(draft.stops.every(stop => stop.address && stop.stayMinutes > 0 && stop.images.length === 0));
    assert.ok(validWebp(await readFile(new URL('../' + candidate.coverFile, import.meta.url))));
  }
});

test('해리포터 항로는 개막 전과 종료 후의 저장·출항 날짜를 거부한다', () => {
  const course = recommendation('seongsu-harry-potter-hogwarts');
  assert.equal(permitsRecommendationDate(course, '2026-12-16'), false);
  assert.equal(permitsRecommendationDate(course, '2026-12-17'), true);
  assert.equal(permitsRecommendationDate(course, '2027-06-20'), true);
  assert.equal(permitsRecommendationDate(course, '2027-06-21'), false);
});

