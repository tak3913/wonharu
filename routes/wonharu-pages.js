import { Router } from 'express';
import { escapeHtml, siteUrl } from '../lib/seo.js';
import { durationLabel, expired, toStoryCourse } from '../lib/curated-courses.js';
import { recommendation, recommendationCover, recommendationSlugs } from '../lib/sailro-recommendations.js';
import { sampleById, validId } from '../lib/wonharu.js';
import { validEvent } from '../lib/wonharu-events.js';
import { icon } from '../public/js/wonharu/art.js';
import { wonharuAuthPage } from '../lib/wonharu-auth-views.js';

export const wonharuPages = Router();
const description = '다른 사람의 하루를 원형 시간표로 구경하고, 나의 하루도 동그랗게 남겨보세요.';
const nav = (path, active, name, glyph, style = '') =>
  `<a href="${path}" class="${style}"${path === active ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span></a>`;

function recommendedCourses() {
  const picks = recommendationSlugs.map(recommendation)
    .filter(course => course?.themes?.includes('date') && !expired(course))
    .map(course => toStoryCourse(course))
    .sort((a, b) => (a.featured ?? 99) - (b.featured ?? 99));
  if (!picks.length) return '';
  return `<section class="recommended-courses" aria-labelledby="recommended-courses-title">
  <header><h2 id="recommended-courses-title">추천 데이트 코스</h2><a href="/discover">코스 더 보기 ${icon('right', 17)}</a></header>
  <div class="recommended-course-grid">${picks.map(course => `<a class="recommended-course" href="${escapeHtml(course.detailUrl)}">
    <img src="${escapeHtml(course.image || recommendationCover(course.slug))}" alt="" loading="lazy" width="450" height="270">
    <div><h3>${escapeHtml(course.title)}</h3>
    <p>${escapeHtml([course.area, durationLabel(course.duration), '장소 ' + course.stopCount + '곳'].filter(Boolean).join(' · '))}</p></div>
  </a>`).join('')}</div></section>`;
}

function render(path, screen, title, id = '', source = '', auth = null) {
  const fullTitle = title ? title + ' · 원하루' : '원하루 — 동그라미로 보는 하루';
  const canonical = siteUrl() + path;
  const robots = screen === 'home' ? 'index, follow' : 'noindex, follow';
  const content = auth
    ? `<main data-page="${auth.page}" class="auth-main"><h1 class="sr-only">${escapeHtml(title)}</h1>${auth.body}</main>`
    : null;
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
<link rel="stylesheet" href="/css/wonharu.css">${auth ? '<link rel="stylesheet" href="/css/wonharu-auth.css">' : ''}<script defer src="/js/auth.bundle.js"></script>
${auth ? '' : '<script type="module" src="/js/wonharu/app.js"></script>'}</head>
<body data-brand="wonharu">
<header class="top"><div class="top-inner">
<a class="wordmark" href="/" aria-label="원하루 홈"><img src="/assets/wonharu/mark.svg" width="49" height="49" alt=""><span>원하루</span><i class="rays" aria-hidden="true"></i></a>
<nav class="main-nav" aria-label="주 메뉴">${nav('/', path, '홈', 'home')}${nav('/library', path, '보관함', 'box')}${nav('/my-calendar', path, '내 달력', 'calendar')}</nav>
${nav('/draw', path, '하루 그리기', 'pencil', 'crayon draw-link')}
</div></header>
${content || `<main><div id="wonharu" data-screen="${screen}" data-id="${escapeHtml(id)}" data-source="${escapeHtml(source)}">
<h1 class="sr-only">${escapeHtml(title || '원하루')}</h1>
<noscript>원하루의 원형 시간표를 보려면 JavaScript를 켜주세요.</noscript>
</div>
${screen === 'home' ? recommendedCourses() : ''}
</main>`}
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
for (const [path, screen, title] of [['/draw', 'draw', '하루 그리기'], ['/library', 'library', '보관함'], ['/my-calendar', 'calendar', '내 달력'], ['/seoul-events', 'events', '서울 행사 둘러보기']]) {
  wonharuPages.get(path, (_req, res) => res.type('html').send(render(path, screen, title)));
}
wonharuPages.get('/day/:id', (req, res, next) => {
  const { id } = req.params;
  const sample = sampleById(id);
  if (!sample && !validId(id)) return next();
  res.set('Cache-Control', 'no-store').type('html').send(render('/day/' + id, 'day', sample?.title, id));
});

wonharuPages.get('/seoul-events/:source/:id', (req, res, next) => {
  const { source, id } = req.params;
  if (!validEvent(source, id)) return next();
  return res.type('html').send(render('/seoul-events/' + source + '/' + id, 'event', '서울 행사', id, source));
});

// 회원 화면도 원하루 모양으로 보여준다. 폼 동작은 /js/auth.bundle.js(auth-pages.js)가 main[data-page]를 보고 붙인다.
const authPages = {
  '/login': ['login', '로그인'], '/signup': ['signup', '회원가입'], '/forgot-password': ['forgot', '비밀번호 찾기'],
  '/reset-password': ['reset', '새 비밀번호 설정'], '/auth/verify-email': ['verify-email', '이메일 인증'],
  '/auth/confirmed': ['confirmed', '이메일 인증 완료'], '/auth/error': ['auth-error', '인증 오류'], '/welcome': ['welcome', '시작하기'],
};
wonharuPages.get(Object.keys(authPages), (req, res) => {
  const path = req.path.replace(/\/$/, '');
  const [page, title] = authPages[path];
  res.set('Cache-Control', 'no-store').type('html')
    .send(render(path, 'auth', title, '', '', { page, body: wonharuAuthPage(page, req.query) }));
});
