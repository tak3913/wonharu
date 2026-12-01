import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { communityApi, publicExplorer, avatarUrl } from './daylog-community.js';
import { voyageApi, publicJournal } from './daylog-voyages.js';
import { uuidPattern, voyagePhotoUrl } from '../public/js/daylog/config.js';
import { daylogApi, publicCourse } from './daylog-api.js';
import { absolute, escapeHtml, HOME_DESCRIPTION, HOME_TITLE, OG_IMAGE_PATH, homeJsonLd, siteUrl } from '../lib/seo.js';
import { icon } from '../public/js/daylog/icons.js';

export const daylogRouter = Router();
const legacyHome = fileURLToPath(new URL('../public/culture-calendar.html', import.meta.url));
const calendar = readFileSync(new URL('../public/calendar.html', import.meta.url), 'utf8');
const authMarkup = calendar.slice(calendar.indexOf('  <div id="authModal"'), calendar.indexOf('  <div id="toast"'))
  .trim().replace(/^<div id="authModal"[^>]*>/, '<dialog id="authModal" class="day-dialog" aria-labelledby="authTitle">')
  .replace(/<\/div>$/, '</dialog>');
const links = [
  ['/', '홈', 'home'], ['/discover', '탐험', 'compass'], ['/create-course', '코스 만들기', 'plus'],
  ['/calendar', '내 일정', 'calendar'], ['/my-log', '마이로그', 'user'], ['/community','커뮤니티','users'],
];
const navigation = (path, mobile) => (mobile ? links.slice(0,5) : links.filter(([href])=>href!=='/my-log')).map(([href, name, symbol]) =>
  `<a href="${href}"${path === href || (mobile && href === '/discover' && /^\/(community|explorers|journals)(\/|$)/.test(path)) ? ' aria-current="page"' : ''}>${mobile ? icon(symbol) : ''}<span>${mobile && href === '/calendar' ? '일정' : name}</span></a>`).join('');
const brand = (variant = 'horizontal') => `<img class="day-brand" src="/assets/daylog/logo-${variant}.svg" alt="DAYLOG" width="175" height="46">`;
const pages = {
  '/': ['home', HOME_TITLE],
  '/discover': ['discover', '코스 탐험 | DAYLOG'],
  '/my-log': ['saved', '마이로그 | DAYLOG'],
  '/create-course': ['create', '코스 만들기 | DAYLOG'],
  '/community': ['community','커뮤니티 | DAYLOG'],
  '/shipyard': ['shipyard','나의 조선소 | DAYLOG'],
  '/collection': ['collection','탐험 도감 | DAYLOG'],
  '/profile-settings': ['profile-settings','프로필 설정 | DAYLOG'],
  '/notifications': ['inbox','알림 | DAYLOG'],
  '/community/reports': ['reports','신고 검토 | DAYLOG'],
};
function renderPage(path, page, title, course) {
  const description = course?.description || HOME_DESCRIPTION;
  const canonical = absolute(path, siteUrl());
  const ogImage = absolute(course?.image || OG_IMAGE_PATH, siteUrl());
  const indexable = page === 'home' || page === 'discover' || page === 'journal' || page === 'explorer' || page === 'community' || (page === 'detail' && course?.source === 'database');
  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#F8FAFC"><title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${indexable ? 'index' : 'noindex'}, follow">
<link rel="canonical" href="${escapeHtml(canonical)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:site_name" content="DAYLOG"><meta property="og:locale" content="ko_KR"><meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:image" content="${escapeHtml(ogImage)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><meta name="twitter:image" content="${escapeHtml(ogImage)}">
${page === 'home' ? `<script type="application/ld+json">${JSON.stringify(homeJsonLd(siteUrl()))}</script>` : ''}
<link rel="stylesheet" href="/css/daylog.css">
<link rel="stylesheet" href="/css/daylog-voyage.css">
<link rel="stylesheet" href="/css/daylog-community.css">
<script type="module" src="/js/daylog/app.js"></script><script src="/js/calendar-store.js" defer></script><script src="/js/auth.bundle.js" defer></script>
</head><body>
<a class="skip-link" href="#main">본문으로 건너뛰기</a>
<header class="day-header"><div class="frame header-inner">
<a href="/" aria-label="DAYLOG 홈">${brand()}</a>
<nav class="desktop-nav" aria-label="주요 메뉴">${navigation(path, false)}</nav>
<div class="utilities">
<a class="icon-button region-shortcut" href="/discover#explore-search" aria-label="지역 검색">${icon('search')}</a>
<a class="icon-button" href="/my-log?tab=saved" aria-label="저장한 코스">${icon('bookmark')}</a>
<a class="icon-button notification-link" href="/notifications" aria-label="알림">${icon('bell')}</a>
<button type="button" id="authButton" class="login-button">로그인</button>
</div></div></header>
<main id="main" tabindex="-1" data-page="${page}" data-slug="${escapeHtml(course?.slug || '')}"><div class="frame initial"><h1 class="sr-only">${escapeHtml(title)}</h1><p role="status">${page === 'not-found' ? '코스를 찾을 수 없습니다.' : 'DAYLOG 콘텐츠를 불러오는 중입니다.'}</p></div>
<noscript><p class="frame">코스를 보려면 JavaScript를 켜주세요.</p></noscript></main>
<footer class="day-footer"><div class="frame footer-inner"><div>${brand('dark')}<p>Every day, a new voyage.</p></div><nav aria-label="하단 메뉴"><a href="/discover">코스 탐험</a><a href="/calendar">내 일정</a><a href="/explore">공연·전시 검색</a><a href="/events">공개 행사</a></nav></div></footer>
<nav class="mobile-nav" aria-label="모바일 메뉴">${navigation(path, true)}</nav>
${authMarkup}
<dialog id="schedule" class="day-dialog" aria-labelledby="schedule-title"><header><h2 id="schedule-title">일정에 추가</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header><form id="course-schedule"><p id="schedule-course"></p><label>방문 날짜<input name="date" type="date" required></label><p id="schedule-message" role="status"></p><button class="button primary" type="submit">이 날짜에 추가</button></form><a id="schedule-link" href="/calendar" hidden>내 일정에서 보기</a></dialog>
<dialog id="existing-voyage" class="day-dialog" aria-labelledby="existing-voyage-title"><header><h2 id="existing-voyage-title">이미 진행 중인 항해가 있어요</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header>
<p>진행 중인 항해를 이어가거나, 종료하고 새 항해를 시작할 수 있어요.</p><div class="editor-bottom"><a id="existing-voyage-link" class="button primary" href="/my-log?tab=voyages">이어서 항해하기</a><button class="button secondary" type="button" data-replace-voyage>종료하고 새 항해 시작</button></div></dialog>
<dialog id="report-dialog" class="day-dialog" aria-labelledby="report-title"><header><h2 id="report-title">콘텐츠 신고</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header>
<form id="content-report" class="editor-fields"><label>사유<select required name="reason"><option value="">사유 선택</option><option value="spam">스팸 또는 광고</option><option value="abuse">괴롭힘 또는 부적절한 표현</option><option value="privacy">개인정보 침해</option><option value="other">기타</option></select></label>
<label>추가 설명<textarea name="detail" maxlength="500" rows="3"></textarea></label><p role="status" id="report-result"></p><button class="button primary" type="submit">신고 제출</button></form></dialog>
<div id="day-toast" role="status" aria-live="polite"></div>
</body></html>`;
}

daylogRouter.use('/api/daylog', communityApi);
daylogRouter.use('/api/daylog', voyageApi);
daylogRouter.use('/api/daylog', daylogApi);
daylogRouter.get('/index.html', (_req, res) => res.sendFile(legacyHome));
daylogRouter.get(Object.keys(pages), (req, res) => {
  // Keep published event save/favorite links and legacy calendar entry points working.
  if (req.path === '/' && req.query.detail) return res.sendFile(legacyHome);
  const path = req.path.toLowerCase().replace(/\/$/, '') || '/';
  const [page, title] = pages[path];
  res.type('html').send(renderPage(path, page, title));
});
daylogRouter.get('/courses/:slug', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const course = await publicCourse(req.params.slug);
    const path = course ? `/courses/${course.slug}` : '/discover';
    return res.status(course ? 200 : 404).type('html')
      .send(renderPage(path, course ? 'detail' : 'not-found', course ? `${course.title} | DAYLOG` : '코스를 찾을 수 없습니다 | DAYLOG', course));
  } catch {
    return res.status(503).type('html').send(renderPage('/discover', 'unavailable', '코스에 연결할 수 없습니다 | DAYLOG'));
  }
});

daylogRouter.get('/voyages/:id', (req, res) => {
  const { id } = req.params;
  const valid = uuidPattern.test(id);
  res.set('Cache-Control', 'no-store').status(valid ? 200 : 404).type('html')
    .send(renderPage('/voyages/' + encodeURIComponent(id), valid ? 'voyage' : 'journey-not-found', '나의 항해 | DAYLOG', { slug: valid ? id : '' }));
});
daylogRouter.get('/journals/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const journal = await publicJournal(req.params.id);
    if (!journal) return res.status(404).type('html').send(renderPage('/discover', 'journey-not-found', '항해일지를 찾을 수 없습니다 | DAYLOG'));
    const share = { slug: journal.id, description: journal.introduction || journal.courseTitle + ' 항해일지',
      image: journal.cover ? voyagePhotoUrl(journal.id, journal.cover, true) : null };
    res.type('html').send(renderPage('/journals/' + journal.id, 'journal', journal.title + ' | DAYLOG', share));
  } catch {
    res.status(503).type('html').send(renderPage('/discover', 'unavailable', '항해일지를 불러올 수 없습니다 | DAYLOG'));
  }
});

daylogRouter.get('/explorers/:id', async (req,res) => {
  res.set('Cache-Control','no-store');
  try {
    const person=await publicExplorer(req.params.id);
    if (!person) return res.status(404).type('html').send(renderPage('/community','community-missing','프로필을 찾을 수 없습니다 | DAYLOG'));
    const meta={slug:person.id,description:person.introduction,image:person.avatar?avatarUrl(person.id,person.avatar):null};
    res.type('html').send(renderPage('/explorers/'+person.id,'explorer',person.nickname+' | DAYLOG',meta));
  } catch {
    res.status(503).type('html').send(renderPage('/community','unavailable','프로필을 불러올 수 없습니다 | DAYLOG'));
  }
});
