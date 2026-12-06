import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { showsRouter } from './routes/shows.js';
import { exhibitionsRouter } from './routes/exhibitions.js';
import { eventsRouter } from './routes/events.js';
import { regionsRouter } from './routes/regions.js';
import { daylogRouter } from './routes/daylog.js';
import { seoRouter } from './routes/seo.js';
import { renderStatusPage, siteUrl } from './lib/seo.js';
import { flagGuard } from './lib/sailro-flags.js';
import { sailroApi } from './routes/sailro.js';
import { wonharuApi } from './routes/wonharu.js';
import { renderWonharuStatus, wonharuPages } from './routes/wonharu-pages.js';
import { wonharuRedirects } from './routes/wonharu-redirects.js';

const app = express();
// Demo courses are disabled in production by the router; flag the misconfiguration loudly as well.
if (process.env.NODE_ENV === 'production' && process.env.DAYLOG_DEMO === '1') console.error('[daylog] DAYLOG_DEMO=1 is ignored in production. Remove it from the deployment environment.');
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
app.disable('x-powered-by');
app.use((_req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' }); next(); });
// JSON APIs stay fetchable for rendering but are never indexed.
app.use('/api', (_req, res, next) => { res.set('X-Robots-Tag', 'noindex'); next(); });
app.get('/api/auth/config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  const unavailable = reason => { console.error(`[auth/config] ${reason}`); return res.status(503).json({ error: '로그인 서비스를 준비하지 못했습니다. 잠시 후 다시 시도해주세요.' }); };
  if (!url || !key) return unavailable('SUPABASE_URL 또는 SUPABASE_ANON_KEY 환경변수가 없습니다.');
  try {
    if (key.startsWith('sb_secret_') || JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'service_role') {
      return unavailable('SUPABASE_ANON_KEY에 secret/service_role 키가 들어 있습니다. 공개용 anon/publishable 키로 바꿔주세요.');
    }
  } catch { /* publishable keys are not JWTs */ }
  // Supabase anon/publishable key is public. Service-role and external API keys stay on the server.
  // Only providers that are enabled in Supabase Auth are listed. Default: Google (enabled in production as of 2026-12-01).
  const allowed = ['google', 'kakao', 'naver'];
  const providers = (process.env.DAYLOG_AUTH_PROVIDERS ?? 'google').split(',').map(item => item.trim()).filter(item => allowed.includes(item));
  res.json({ url, anonKey: key, naverProvider: process.env.NAVER_AUTH_PROVIDER || 'custom:naver', providers });
});
app.use('/api/shows', showsRouter);
app.use('/api/exhibitions', exhibitionsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/regions', regionsRouter);
app.use('/api/sailro', sailroApi);
app.use('/api/daylog/wonharu', wonharuApi);
// 세일로 검증용 기능 플래그: 숨긴 기능의 화면 주소는 홈으로 보낸다(/explore 포함).
app.use(wonharuRedirects);
app.use(flagGuard);
app.use(seoRouter);
app.use(wonharuPages);
app.use(daylogRouter);
app.use(express.static(publicDir));
app.use('/api', (_req, res) => res.status(404).json({ error: '요청한 API가 없습니다.' }));
app.use((req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(404).type('text/plain').send('Not Found');
  res.status(404).set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=0, s-maxage=60' }).type('html').send(renderWonharuStatus(404));
});

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || '')) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`DAYLOG: http://localhost:${port}`));
}

export default app;
