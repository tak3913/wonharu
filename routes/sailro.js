import { recommendation } from '../lib/sailro-recommendations.js';
import express, { Router } from 'express';
import { normalizeEvent, recordEvent } from '../lib/sailro-events.js';
import { weekendEvents } from '../lib/sailro-weekend.js';
import { expired, seoulToday, toStoryCourse, visibleCourses } from '../lib/curated-courses.js';
import { supabaseFor, daylogResult } from '../lib/supabase.js';
import { regions } from '../lib/daylog-catalog.js';

// 세일로 2주 검증용 API. /api/sailro/*
export const sailroApi = Router();
const memo = new Map();
sailroApi.get('/weekend', async (_req, res) => {
  const today = seoulToday();
  try {
    let entry = memo.get(today);
    if (!entry || entry.expires < Date.now()) {
      entry = { expires: Date.now() + 10 * 60_000, value: weekendEvents({ today }) };
      memo.clear(); memo.set(today, entry);
      entry.value.catch(() => memo.delete(today));
    }
    const result = await entry.value;
    res.set('Cache-Control', result.partial ? 'public, max-age=0, s-maxage=60' : 'public, max-age=0, s-maxage=600, stale-while-revalidate=1800').json(result);
  } catch (error) {
    console.error('[sailro weekend]', error?.message || error);
    res.set('Cache-Control', 'no-store').status(503).json({ error: '이번 주 행사를 잠시 불러오지 못했습니다.' });
  }
});

// 익명 행동 기록. 실패해도 사용자 화면에는 영향을 주지 않는다(항상 204).
const windows = new Map();
function limited(key) {
  const minute = Math.floor(Date.now() / 60_000);
  for (const [entry, value] of windows) if (value.minute < minute) windows.delete(entry);
  const current = windows.get(key) || { minute, count: 0 };
  current.count++; windows.set(key, current);
  return current.count > 120 || windows.size > 5000;
}
sailroApi.post('/track', express.json({ limit: '4kb', type: ['application/json', 'text/plain'] }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const row = normalizeEvent(typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return null; } })() : req.body);
  if (!row) return res.status(400).json({ error: '기록 형식이 올바르지 않습니다.' });
  if (limited(row.anon_id)) return res.status(429).end();
  try { await recordEvent(row); }
  catch (error) { console.error('[sailro track]', error?.message || error); }
  res.status(204).end();
});
sailroApi.use((error, _req, res, _next) => res.status(error.status === 413 ? 413 : 400).json({ error: '기록 형식이 올바르지 않습니다.' }));

// 홈 스토리 목록에 운영팀의 추천과 회원의 공개 코스를 함께 담는다.
const regionName = id => regions.find(item => item.id === id)?.name || '';
const popularity = course => (course.likes || 0) + (course.bookmarks || 0) * 2 + (course.completions || 0) * 3;
function fromDatabase(item) {
  const photo = file => '/api/daylog/photos/' + item.id + '/' + file;
  const curated = item.official ? recommendation(item.slug) : null;
  const metadata = curated ? toStoryCourse(curated) : null;
  const image = item.cover ? photo(item.cover) : item.legacyImage || item.image || null;
  return {
    slug: item.slug, title: item.title, summary: item.description, source: 'database', author: (typeof item.author === 'string' ? item.author : item.author?.nickname) || item.authorName || '',
    authorIntro: '', image, area: regionName(item.region), neighborhood: metadata?.neighborhood || item.region,
    duration: item.estimatedMinutes || item.duration || null, budget: item.cost ?? null,
    upcoming: metadata?.upcoming, opensOn: metadata?.opensOn, opensInDays: metadata?.opensInDays, recommendation: Boolean(metadata),
    stopCount: item.stops?.length || 0, featured: metadata?.featured ?? (item.featured ? (item.featurePriority ? 10 - Math.min(item.featurePriority, 9) : 5) : null),
    likes: item.likes || 0, bookmarks: item.bookmarks || 0, completions: item.completions || 0, event: metadata?.event || null,
    experienceUrl: '/courses/' + item.slug + '?from=home-preview#course-departure', detailUrl: '/courses/' + item.slug,
    stops: (item.stops || []).map(stop => {
      const images = (stop.images || []).map(photo);
      const first = images[0] || stop.legacyImage || stop.image || null;
      return { name: stop.name, kind: stop.kind || '', note: stop.note || stop.recommendation || '', image: first, images: images.length ? images : first ? [first] : [],
        latitude: stop.latitude ?? null, longitude: stop.longitude ?? null, visitTime: stop.visitTime || '' };
    }),
  };
}
sailroApi.get('/courses', async (_req, res) => {
  const courses = visibleCourses().map(course => ({ ...toStoryCourse(course), recommendation: Boolean(recommendation(course.slug)) }));
  const client = supabaseFor();
  if (client) {
    try {
      for (let offset = 0; offset < 1000; offset += 100) {
        const batch = await daylogResult(client.rpc('daylog_public_courses').range(offset, offset + 99));
        courses.push(...batch.filter(item => !item.official || !recommendation(item.slug) || !expired(recommendation(item.slug))).map(fromDatabase));
        if (batch.length < 100) break;
      }
    } catch (error) { console.error('[sailro courses] DB 코스 조회 실패:', error?.message || error); }
  }
  // 인기순: 운영자가 정한 featured(작을수록 위) → 반응 점수
  courses.sort((a, b) => (a.featured ?? 99) - (b.featured ?? 99) || popularity(b) - popularity(a));
  const databaseSlugs = new Set(courses.filter(course => course.source === 'database').map(course => course.slug));
  const visible = courses.filter(course => course.source === 'database' || !databaseSlugs.has(course.slug));
  res.set('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=600').json({ courses: visible });
});
