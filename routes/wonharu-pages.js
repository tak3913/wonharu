import { Router } from 'express';
import { escapeHtml, siteUrl } from '../lib/seo.js';
import { sampleById, validId } from '../lib/wonharu.js';
import { validEvent } from '../lib/wonharu-events.js';
import { icon } from '../public/js/wonharu/art.js';
import { wonharuAuthPage } from '../lib/wonharu-auth-views.js';
import { courseDays } from '../lib/wonharu-courses.js';
import { policyBody, wonharuPolicies } from '../lib/wonharu-policies.js';

export const wonharuPages = Router();
const description = '다른 사람의 하루를 원형 시간표로 구경하고, 나의 하루도 동그랗게 남겨보세요.';
const nav = (path, active, name, glyph, style = '') =>
  `<a href="${path}" class="${style}"${path === active ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${name}</span></a>`;

const homeDescription = '산책, 데이트, 평범한 일상까지. 원형 시간표로 보고 내 달력에 담거나 사진으로 남겨보세요.';
const homeIntro = `<section class="workspace home-hero" aria-labelledby="home-title">
  <div class="home-hero-copy">
    <h1 id="home-title">다른 사람의 하루를 보고,<br class="home-title-break"> <span class="home-pencil-emphasis">내 하루</span>를 만들어보세요.</h1>
    <p>${homeDescription}</p>
    <div class="home-start">
      <a class="crayon" href="#recommended-days">추천 하루 보기 ${icon('right', 17)}</a>
      <a class="pill" href="/day/solo-sunday">${icon('leaf', 18)} 혼자 보낸 일요일</a>
    </div>
  </div>
  <img class="home-hero-mark" src="/assets/wonharu/mark.svg" width="132" height="132" alt="">
</section>
<div data-home-content></div>`;

// auth: { page, body } — 회원·정책·안내처럼 서버에서 완성한 본문. options: { robots, description, status }
function render(path, screen, title, id = '', source = '', auth = null, options = {}) {
  const fullTitle = title ? title + ' · 원하루' : '원하루 — 동그라미로 보는 하루';
  const canonical = siteUrl() + path;
  const robots = options.robots || (screen === 'home' ? 'index, follow' : 'noindex, follow');
  const summary = options.description || (screen === 'home' ? homeDescription : description);
  const content = auth
    ? `<main${auth.page ? ` data-page="${auth.page}"` : ''} class="auth-main">${auth.heading === false ? '' : `<h1 class="sr-only">${escapeHtml(title)}</h1>`}${auth.body}</main>`
    : null;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(summary)}"><meta name="robots" content="${robots}">
<meta name="theme-color" content="#fbf2e2"><link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="원하루">
<meta property="og:title" content="${escapeHtml(fullTitle)}"><meta property="og:description" content="${escapeHtml(summary)}">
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
<nav class="main-nav" aria-label="주 메뉴">${nav('/', path, '홈', 'home')}${nav('/seoul-events', screen === 'event' ? '/seoul-events' : path, '행사 둘러보기', 'pin')}${nav('/library', path, '보관함', 'box')}${nav('/my-calendar', path, '내 달력', 'calendar')}</nav>
${nav('/draw', path, '하루 그리기', 'pencil', 'crayon draw-link')}
</div></header>
${content || `<main><div id="wonharu" data-screen="${screen}" data-id="${escapeHtml(id)}" data-source="${escapeHtml(source)}">
${screen === 'home' ? homeIntro : `<h1 class="sr-only">${escapeHtml(title || '원하루')}</h1>`}
<noscript>원하루의 원형 시간표를 보려면 JavaScript를 켜주세요.</noscript>
</div>
</main>`}
${auth ? '' : `<script type="application/json" id="wonharu-courses">${JSON.stringify(courseDays()).replaceAll('<', '\\u003c')}</script>`}
<footer class="site-foot"><a href="/terms">이용약관</a><a href="/privacy">개인정보 처리방침</a><a href="/contact">문의하기</a></footer>
<div id="toast" class="toast" role="status" aria-live="polite"></div>
<dialog id="share-box" class="share-box" aria-labelledby="share-title"><form method="dialog">
<button class="plain icon-button" value="close" aria-label="닫기">${icon('close')}</button>
<h2 id="share-title">하루 공유하기</h2><label>공유 링크<input data-share-address readonly></label>
<button type="button" class="crayon" data-copy>링크 복사</button>
</form></dialog>
</body></html>`;
}

wonharuPages.get('/', (req, res, next) => {
  res.type('html').send(render('/', 'home'));
});
for (const [path, screen, title] of [['/draw', 'draw', '하루 그리기'], ['/library', 'library', '보관함'], ['/my-calendar', 'calendar', '내 달력'], ['/seoul-events', 'events', '행사 둘러보기']]) {
  wonharuPages.get(path, (_req, res) => res.type('html').send(render(path, screen, title)));
}
wonharuPages.get('/day/:id', (req, res, next) => {
  const { id } = req.params;
  const sample = sampleById(id);
  if (!sample && !validId(id)) return next();
  // 운영자 추천 코스는 검색에 노출하고, 사람들의 하루는 링크로만 연다.
  res.set('Cache-Control', 'no-store').type('html').send(render('/day/' + id, 'day', sample?.title, id, '', null,
    sample?.official ? { robots: 'index, follow', description: sample.introduction } : {}));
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

// 이용약관·개인정보 처리방침·위치 정보·문의
wonharuPages.get(Object.keys(wonharuPolicies), (req, res) => {
  const path = req.path.replace(/\/$/, '');
  const policy = wonharuPolicies[path];
  res.set('Cache-Control', 'public, max-age=0, s-maxage=3600').type('html')
    .send(render(path, 'document', policy.title, '', '', { page: 'document', body: policyBody(path), heading: false },
      { robots: 'index, follow', description: policy.description }));
});

// 내 정보(계정): 로그인 정보, 비밀번호, 관심사, 로그아웃, 계정 삭제. 동작은 auth-pages.js settings().
wonharuPages.get('/settings', (_req, res) => {
  res.set('Cache-Control', 'no-store').type('html').send(render('/settings', 'settings', '내 정보', '', '', { page: 'settings', heading: false,
    body: `<section class="sketch-sheet settings-page"><header class="settings-head"><h1>내 정보</h1><p>로그인과 계정을 관리해요.</p></header>
    <p class="form-status" role="status" aria-live="polite" data-auth-status></p>
    <div class="settings-body" data-settings-body><p role="status">내 정보를 불러오고 있어요…</p></div></section>` }));
});

// 없는 주소·일시 오류도 원하루 화면으로.
export function renderWonharuStatus(status) {
  const missing = status === 404;
  return render('', 'status', missing ? '페이지를 찾을 수 없어요' : '잠시 후 다시 시도해주세요', '', '', { heading: false,
    body: `<section class="sketch-sheet status-sheet"><h1>${missing ? '이 페이지는 비어 있어요' : '잠시 후 다시 시도해주세요'}</h1>
    <p>${missing ? '주소가 바뀌었거나 지워진 페이지예요.' : '정보를 불러오지 못했어요. 잠시 후 새로고침해주세요.'}</p>
    <p class="status-actions"><a class="crayon" href="/">홈으로</a><a class="pill" href="/draw">하루 그리기</a></p></section>` },
    { robots: 'noindex, follow' });
}
