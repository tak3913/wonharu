import { Router } from 'express';
import { createPublicEventsService, parseEventFilters } from '../lib/public-events.js';

export const eventsRouter = Router();
let service;
function getService() {
  if (!service) service = createPublicEventsService({
    url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  return service;
}

eventsRouter.get('/', async (req, res) => {
  let filters;
  try { filters = parseEventFilters(req.query); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  try { return res.json(await getService().list(filters)); }
  catch { return res.status(503).json({ error: '공개 행사 DB를 조회할 수 없습니다.' }); }
});

eventsRouter.get('/:id', async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) return res.status(400).json({ error: '행사 ID가 올바르지 않습니다.' });
  try {
    const event = await getService().detail(req.params.id);
    return event ? res.json({ event }) : res.status(404).json({ error: '공개 행사를 찾지 못했습니다.' });
  } catch { return res.status(503).json({ error: '공개 행사 DB를 조회할 수 없습니다.' }); }
});
