import { Router } from 'express';
import { getShow, listShows, KopisError } from '../lib/kopis.js';

export const showsRouter = Router();

function sendError(error, res) {
  const status = error instanceof KopisError ? error.status : 500;
  res.status(status).json({ error: status === 500 ? '공연 정보를 불러오지 못했습니다.' : error.message });
}

showsRouter.get('/', async (req, res) => {
  const month = String(req.query.month ?? '');
  const date = String(req.query.date ?? '');
  const page = Number(req.query.page ?? 1);
  const parsedDate = new Date(`${date}T00:00:00Z`);
  const validDate = /^(19|20)\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(date) &&
    !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
  if ((date ? !validDate : !/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(month)) || !Number.isInteger(page) || page < 1 || page > 999) {
    return res.status(400).json({ error: '날짜 또는 페이지 값이 올바르지 않습니다.' });
  }
  try { res.json(await listShows({ month: date ? undefined : month, date: date || undefined, page, rows: date ? 100 : 30 })); }
  catch (error) { sendError(error, res); }
});

showsRouter.get('/:id', async (req, res) => {
  if (!/^PF\d{6,}$/.test(req.params.id)) return res.status(400).json({ error: '공연 ID가 올바르지 않습니다.' });
  try {
    const show = await getShow(req.params.id);
    if (!show) return res.status(404).json({ error: '공연 정보를 찾지 못했습니다.' });
    res.json({ show });
  } catch (error) { sendError(error, res); }
});
