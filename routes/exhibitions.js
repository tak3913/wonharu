import { Router } from 'express';
import { CultureError, getExhibition, listExhibitions } from '../lib/culture.js';

export const exhibitionsRouter = Router();
// 성공 응답만 Vercel CDN에 10분 캐시: 첫 화면 속도를 높이고 외부 API 호출 한도를 보호한다.
const CACHE = 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600';

// 키 누락·외부 API 장애 같은 운영 정보는 서버 로그에만 남기고 사용자에게는 안내 문구만 보낸다.
function sendError(error, res) {
  const status = error instanceof CultureError ? error.status : 500;
  res.set('Cache-Control', 'no-store');
  if (status >= 500) console.error('[exhibitions]', error?.message || error);
  res.status(status).json({ error: status >= 500 ? '전시 정보를 잠시 불러오지 못했습니다.' : error.message });
}

exhibitionsRouter.get('/', async (req, res) => {
  const month = String(req.query.month ?? '');
  const date = String(req.query.date ?? '');
  const page = Number(req.query.page ?? 1);
  const parsedDate = new Date(`${date}T00:00:00Z`);
  const validDate = /^(19|20)\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(date) &&
    !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
  if ((date ? !validDate : !/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(month)) || !Number.isInteger(page) || page < 1 || page > 999) {
    return res.status(400).json({ error: '날짜 또는 페이지 값이 올바르지 않습니다.' });
  }
  try { res.set('Cache-Control', CACHE).json(await listExhibitions({ month: date ? undefined : month, date: date || undefined, page, rows: date ? 100 : 30 })); }
  catch (error) { sendError(error, res); }
});

exhibitionsRouter.get('/:id', async (req, res) => {
  if (!/^\d{1,12}$/.test(req.params.id)) return res.status(400).json({ error: '전시 ID가 올바르지 않습니다.' });
  try {
    const exhibition = await getExhibition(req.params.id);
    if (!exhibition) return res.status(404).json({ error: '전시 정보를 찾지 못했습니다.' });
    res.set('Cache-Control', CACHE).json({ exhibition });
  } catch (error) { sendError(error, res); }
});
