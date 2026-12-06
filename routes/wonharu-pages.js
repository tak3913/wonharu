import { Router } from 'express';
import { escapeHtml, siteUrl } from '../lib/seo.js';
import { sampleById, validId } from '../lib/wonharu.js';
import { icon } from '../public/js/wonharu/art.js';

export const wonharuPages = Router();
const description = '다른 사람의 하루를 원형 시간표로 구경하고, 나의 하루도 동그랗게 남겨보세요.';
const nav = (path, active, name, glyph, style = '') =>
  `<a href="${path}" class="${style}"${path === active ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span></a>`;

function render(path, screen, title, id = '') {
  const fullTitle = title ? title + ' · 원하루' : '원하루 — 동그라미로 보는 하루';
  const canonical = siteUrl() + path;
  const robots = screen === 'home' ? 'index, follow' : 'noindex, follow';
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${description}"><meta name="robots" content="${robots}">
<meta name="theme-color" content="#fbf2e2"><link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="원하루">
<meta property="og:title" content="${escapeHtml(fullTitle)}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta property="og:image" content="${escapeHtml(siteUrl() + '/assets/wonharu/cafe.jpg')}">
<meta name="twitter:card" content="summary_large_image">
${screen === 'home' ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: '원하루', url: canonical }).replaceAll('<', '\\u003c')}</script>` : ''}
<link rel="icon" type="image/svg+xml" href="/assets/wonharu/mark.svg">
<link rel="preload" as="font" href="/assets/wonharu/Gaegu-Bold.ttf" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/css/wonharu.css"><script defer src="/js/auth.bundle.js"></script>
<script type="module" src="/js/wonharu/app.js"></script></head>
<body>
<header class="top"><div class="top-inner">
<a class="wordmark" href="/" aria-label="원하루 홈"><img src="/assets/wonharu/mark.svg" width="49" height="49" alt=""><span>원하루</span><i class="rays" aria-hidden="true"></i></a>
<nav class="main-nav" aria-label="주 메뉴">${nav('/', path, '홈', 'home')}${nav('/library', path, '보관함', 'box')}</nav>
${nav('/draw', path, '하루 그리기', 'pencil', 'crayon draw-link')}
</div></header>
<main id="wonharu" data-screen="${screen}" data-id="${escapeHtml(id)}">
<h1 class="sr-only">${escapeHtml(title || '원하루')}</h1>
<noscript>원하루의 원형 시간표를 보려면 JavaScript를 켜주세요.</noscript>
</main>
<footer class="site-foot"><a href="/sailro">기존 세일로 코스</a><a href="/terms">이용약관</a><a href="/privacy">개인정보 처리방침</a><a href="/contact">문의하기</a></footer>
<div id="toast" class="toast" role="status" aria-live="polite"></div>
<dialog id="share-box" class="share-box" aria-labelledby="share-title"><form method="dialog">
<button class="plain icon-button" value="close" aria-label="닫기">${icon('close')}</button>
<h2 id="share-title">하루 공유하기</h2><label>공유 링크<input data-share-address readonly></label>
<button type="button" class="crayon" data-copy>링크 복사</button>
</form></dialog>
</body></html>`;
}

wonharuPages.get('/', (req, res, next) => {
  if (req.query.detail || req.query.category || req.query.region) return next();
  res.type('html').send(render('/', 'home'));
});
for (const [path, screen, title] of [['/draw', 'draw', '하루 그리기'], ['/library', 'library', '보관함']]) {
  wonharuPages.get(path, (_req, res) => res.type('html').send(render(path, screen, title)));
}
wonharuPages.get('/day/:id', (req, res, next) => {
  const { id } = req.params;
  const sample = sampleById(id);
  if (!sample && !validId(id)) return next();
  res.set('Cache-Control', 'no-store').type('html').send(render('/day/' + id, 'day', sample?.title, id));
});
