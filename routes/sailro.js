import { Router } from 'express';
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
