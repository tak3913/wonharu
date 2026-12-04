import express, { Router } from 'express';
import { normalizeEvent, recordEvent } from '../lib/sailro-events.js';
import { weekendEvents } from '../lib/sailro-weekend.js';
import { seoulToday } from '../lib/curated-courses.js';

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
