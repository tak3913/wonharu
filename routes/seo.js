import { Router } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicEventsService } from '../lib/public-events.js';
import { UUID, renderEventListPage, renderEventPage, renderStatusPage, robotsTxt, siteUrl, sitemapEntries, sitemapXml, todayInSeoul } from '../lib/seo.js';

export const seoRouter = Router();
let service;
// Tests may inject a fake service; production lazily uses the existing public (anon + RLS) service.
export function setSeoService(value) { service = value; }
function getService() {
  if (!service) service = createPublicEventsService({
    url: process.env.SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  return service;
}

const PAGE_CACHE = 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600';
const SITEMAP_CACHE = 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';
const sendHtml = (res, status, html, robots, cache = PAGE_CACHE) => {
  res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status >= 500 ? 'no-store' : cache });
  if (robots) res.set('X-Robots-Tag', robots);
  if (status === 503) res.set('Retry-After', '120');
  return res.send(html);
};
const notFound = res => sendHtml(res, 404, renderStatusPage(404, siteUrl()), 'noindex', 'public, max-age=0, s-maxage=60');
const unavailable = (res, error) => {
  console.error('[seo] 공개 행사 조회 실패:', error?.message || error);
  return sendHtml(res, 503, renderStatusPage(503, siteUrl()), 'noindex');
};

// 공연·전시 찾기 페이지. Vercel에서는 vercel.json rewrite로 정적 파일을 바로 제공한다.
const explorePage = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'explore.html');
seoRouter.get('/explore', (_req, res) => res.sendFile(explorePage));
const calendarPage = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'calendar.html');
seoRouter.get('/calendar', (_req, res) => res.sendFile(calendarPage));

seoRouter.get('/robots.txt', (_req, res) => {
  res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=3600, s-maxage=86400').send(robotsTxt(siteUrl()));
});

// Built from the database on request (CDN-cached for an hour) so publish/archive changes reach the sitemap without a deploy.
seoRouter.get('/sitemap.xml', async (_req, res) => {
  const origin = siteUrl();
  try {
    const events = [];
    for (let offset = 0; offset < 50000; offset += 1000) {
      const page = await getService().listPublished({ limit: 1000, offset });
      events.push(...page.events);
      if (offset + 1000 >= page.total || page.events.length === 0) break;
    }
    const entries = sitemapEntries(events, origin);
    const service = getService();
    if (typeof service.listDaylog === 'function') {
      const { courses, journals } = await service.listDaylog();
      const date = value => value ? String(value).slice(0, 10) : null;
      entries.push(...courses.map(item => ({ loc: `${origin}/courses/${encodeURIComponent(item.slug)}`, lastmod: date(item.publishedAt) })));
      entries.push(...journals.map(item => ({ loc: `${origin}/journals/${item.id}`, lastmod: date(item.publishedAt) })));
      entries.push(...['/community', '/terms', '/privacy', '/community-policy', '/location'].map(path => ({ loc: origin + path })));
    }
    res.type('application/xml; charset=utf-8').set('Cache-Control', SITEMAP_CACHE).send(sitemapXml(entries));
  } catch (error) {
    // A partial sitemap would tell crawlers that pages disappeared, so report a temporary failure instead.
    console.error('[seo] sitemap 생성 실패:', error?.message || error);
    res.status(503).set({ 'Retry-After': '300', 'Cache-Control': 'no-store' }).type('text/plain; charset=utf-8').send('Sitemap temporarily unavailable');
  }
});

seoRouter.get('/events', async (_req, res) => {
  try {
    const { events } = await getService().listPublished({ endFrom: todayInSeoul(), limit: 200 });
    const page = renderEventListPage(events, siteUrl());
    return sendHtml(res, 200, page.html, page.indexable ? null : 'noindex');
  } catch (error) { return unavailable(res, error); }
});

seoRouter.get('/events/:id', async (req, res) => {
  if (!UUID.test(req.params.id)) return notFound(res);
  const id = req.params.id.toLowerCase();
  if (id !== req.params.id) return res.redirect(301, `/events/${id}`);
  try {
    const event = await getService().detail(id);
    if (!event) return notFound(res);
    const page = renderEventPage(event, siteUrl());
    return sendHtml(res, 200, page.html, page.indexable ? null : 'noindex');
  } catch (error) { return unavailable(res, error); }
});

// External KOPIS/문화포털 records stay in the existing modal only. Their detail pages are withheld until the
// providers' reuse terms, accuracy and duplicate handling are confirmed (Phase 5-SEO C-3), so these URLs are 404.
seoRouter.get(['/exhibitions/:id', '/shows/:id'], (_req, res) => notFound(res));
