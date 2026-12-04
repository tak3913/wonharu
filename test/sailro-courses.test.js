import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { coursesByEvent, loadCourses, validateCourse, visibleCourses } from '../lib/curated-courses.js';

const template = JSON.parse(await readFile(new URL('../data/courses/courses.json', import.meta.url), 'utf8')).courses;
const clone = value => JSON.parse(JSON.stringify(value));
async function fixture(courses) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sailro-courses-'));
  const file = path.join(dir, 'courses.json');
  await writeFile(file, JSON.stringify({ courses }));
  return file;
}
function withEnv(values, fn) {
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  return Promise.resolve(fn()).finally(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}

test('운영 코스 파일(data/courses/courses.json)은 형식 오류가 없다 — 틀리면 배포 빌드가 멈춘다', () => {
  const { errors, courses } = loadCourses();
  assert.deepEqual(errors, []);
  assert.ok(courses.length >= 2, '예시 코스 2개 이상');
  assert.ok(courses.some(course => course.type === 'limited') && courses.some(course => course.type === 'permanent'));
});

test('검사기는 빠진 필드를 사람이 읽을 수 있는 말로 알려 준다', () => {
  const broken = clone(template[0]);
  delete broken.validUntil; broken.stops[0].arriveAt = '25:00'; delete broken.stops[1].kakaoPlaceUrl;
  const errors = validateCourse(broken).join('\n');
  assert.match(errors, /validUntil/); assert.match(errors, /arriveAt/); assert.match(errors, /naverPlaceUrl 또는 kakaoPlaceUrl/);
});

test('validUntil이 지난 limited 코스는 목록과 행사별 코스 수에서 숨는다(삭제 아님)', async () => {
  const live = { ...clone(template[0]), slug: 'live-course', published: true, validUntil: '2026-12-06' };
  const ended = { ...clone(template[0]), slug: 'ended-course', published: true, validUntil: '2026-12-03' };
  const always = { ...clone(template[1]), slug: 'always-course', published: true };
  const draft = { ...clone(template[1]), slug: 'draft-course', published: false };
  await withEnv({ SAILRO_COURSES_FILE: await fixture([live, ended, always, draft]) }, () => {
    const slugs = visibleCourses({ today: '2026-12-04' }).map(course => course.slug);
    assert.deepEqual(slugs, ['live-course', 'always-course']);
    assert.equal(coursesByEvent('2026-12-04').get(live.eventId).length, 1);
    assert.deepEqual(visibleCourses({ today: '2026-12-07' }).map(course => course.slug), ['always-course']);
    assert.equal(loadCourses().courses.length, 4, '파일에는 그대로 남아 있다');
  });
});

test('템플릿으로 새 코스를 추가하면 코스 찾기 목록에 반영된다', async () => {
  const added = { ...clone(template[1]), slug: 'new-yeonnam-course', title: '새로 넣은 연남 코스', published: true };
  await withEnv({ SAILRO_COURSES_FILE: await fixture([added]) }, async () => {
    const { default: app } = await import('../server.js');
    const server = app.listen(0); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const catalog = await (await fetch(base + '/api/daylog/courses')).json();
      const item = catalog.courses.find(course => course.slug === 'new-yeonnam-course');
      assert.ok(item, '코스 찾기 목록에 있다');
      assert.equal(item.source, 'curated'); assert.equal(item.region, 'yeonnam');
    } finally { server.close(); }
  });
});
