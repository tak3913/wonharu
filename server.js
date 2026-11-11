import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { showsRouter } from './routes/shows.js';
import { exhibitionsRouter } from './routes/exhibitions.js';
import { eventsRouter } from './routes/events.js';
import { regionsRouter } from './routes/regions.js';

const app = express();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
app.disable('x-powered-by');
app.get('/api/auth/config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).json({ error: 'Supabase 설정이 필요합니다.' });
  try {
    if (key.startsWith('sb_secret_') || JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'service_role') {
      return res.status(503).json({ error: '공개용 Supabase 키를 설정해주세요.' });
    }
  } catch { /* publishable keys are not JWTs */ }
  // Supabase anon/publishable key is public. Service-role and external API keys stay on the server.
  res.json({ url, anonKey: key, naverProvider: process.env.NAVER_AUTH_PROVIDER || 'custom:naver' });
});
app.use('/api/shows', showsRouter);
app.use('/api/exhibitions', exhibitionsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/regions', regionsRouter);
app.use(express.static(publicDir));
app.use('/api', (_req, res) => res.status(404).json({ error: '요청한 API가 없습니다.' }));

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || '')) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`덕캘린더: http://localhost:${port}`));
}

export default app;
