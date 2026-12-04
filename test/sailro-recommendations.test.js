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

test('게시한 DB 추천 항로는 원래 주소와 D-day를 유지하고 목록에 한 번만 나타난다', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-04T11:00:00Z') });
  const { startDaylogBackend } = await import('../scripts/daylog-browser-fixture.js');
  const { origin, query, users, objects, fixtures, close } = await startDaylogBackend(7, { storyCourses: true });
  const [operator] = users;
  const call = (name, params, args) => query('authenticated', operator,
    'select public.daylog_' + name + '(' + params + ') as result', args);
  try {
    const ids = new Map();
    for (const { slug, coverFile, draft, official } of releaseCandidates()) {
      const id = crypto.randomUUID();
      ids.set(slug, id);
      const cover = [operator.id, id, crypto.randomUUID() + '.webp'].join('/');
      const bytes = await readFile(new URL('../' + coverFile, import.meta.url));
      await query('postgres', null, "insert into storage.objects values ('daylog-course-images',$1)", [cover]);
      objects.set('daylog-course-images/' + cover, bytes);
      await call('save_course', '$1,$2,$3,$4', [id, 0, { ...draft, cover }, false]);
      const result = await query('postgres', null,
        "update public.courses set slug=$2, author_display_name='세일로 에디터' where id=$1 and status='draft' returning slug", [id, slug]);
      assert.equal(result.rows[0]?.slug, slug);
      await call('admin_course_update', '$1,$2', [id, official]);
      await call('save_course', '$1,$2,$3,$4', [id, 1, { ...draft, cover }, true]);
    }
    const home = await fetch(origin + '/api/sailro/courses').then(response => response.json());
    const discover = await fetch(origin + '/api/daylog/courses').then(response => response.json());
    for (const [slug,id] of ids) {
      const entry = home.courses.filter(course => course.slug === slug);
      assert.equal(entry.length, 1);
      assert.equal(entry[0].source, 'database');
      assert.equal(entry[0].author, '세일로 에디터');
      assert.equal(discover.courses.filter(course => course.slug === slug).length, 1);
      const response = await fetch(origin + '/courses/' + slug);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /data-page="detail"/);
      assert.match(html, /property="og:title"/);
      assert.match(html, new RegExp('canonical" href="' + origin + '/courses/' + slug + '"'));
      const detail = await fetch(origin + '/api/daylog/courses/' + slug).then(response => response.json());
      assert.equal(detail.id, id);
      assert.equal((await fetch(origin + detail.image)).status, 200);
    }
    const slug = 'seongsu-harry-potter-hogwarts';
    const event = home.courses.find(course => course.slug === slug);
    assert.equal(event.opensOn, '2026-12-17');
    assert.equal(event.upcoming, true);
    assert.equal(event.opensInDays, 13);
    assert.equal(event.event.endDate, '2027-06-20');
    const member = [...fixtures.keys()][1];
    const send = (path, body, method = 'PUT') => fetch(origin + '/api/daylog' + path, {
      method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + member },
    });
    assert.equal((await send('/courses/' + slug + '/schedule', { date: '2026-12-16' })).status, 400);
    assert.equal((await send('/courses/' + slug + '/schedule', { date: '2026-12-17' })).status, 200);
    assert.equal((await send('/voyages', { id: crypto.randomUUID(), courseId: ids.get(slug) }, 'POST')).status, 400);
  } finally { await close(); }
});
