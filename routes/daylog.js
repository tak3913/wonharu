import { BRAND, brandTitle, displayBrandName } from '../public/js/brand.js';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { communityApi, publicExplorer, avatarUrl } from './daylog-community.js';
import { voyageApi, publicJournal } from './daylog-voyages.js';
import { uuidPattern, voyagePhotoUrl } from '../public/js/daylog/config.js';
import { daylogApi, publicCourse } from './daylog-api.js';
import { opsApi } from './daylog-ops.js';
import { memberApi } from './daylog-member.js';
import { policies, policyBody } from '../lib/daylog-policies.js';
import { authPage } from '../lib/daylog-auth-views.js';
import { absolute, escapeHtml, HOME_DESCRIPTION, HOME_TITLE, OG_IMAGE_PATH, homeJsonLd, siteUrl } from '../lib/seo.js';
import { icon } from '../public/js/daylog/icons.js';

import { reviewEnabled, reviewBody } from '../lib/daylog-review.js';
import { enabled, flagGuard, offList } from '../lib/sailro-flags.js';
import { recommendation } from '../lib/sailro-recommendations.js';
import { expired, findCourse, seoulToday } from '../lib/curated-courses.js';
import { courseBody, courseMeta, homeBody, plansBody, tripBody, HOME_DESCRIPTION as SAILRO_HOME_DESCRIPTION, HOME_TITLE as SAILRO_HOME_TITLE } from '../lib/sailro-views.js';
import { weekRange } from '../lib/sailro-weekend.js';
export const daylogRouter = Router();
// Hidden features (config/sailro.json) redirect to the home page before any page renders.
daylogRouter.use(flagGuard);
const legacyHome = fileURLToPath(new URL('../public/culture-calendar.html', import.meta.url));
// The third item is the feature flag (lib/sailro-flags.js) that must be on for the link to appear.
const desktopLinks = [['/', '홈'], ['/discover', '코스 찾기'], ['/explore', '행사', 'eventSearch'], ['/community', '항해일지', 'community'], ['/plans', '내 일정'], ['/create-course', '코스 만들기', 'createCourse']];
const mobileLinks = [['/', '홈', 'home'], ['/discover', '코스 찾기', 'compass'], ['/explore', '행사', 'sparkles', 'eventSearch'], ['/create-course', '코스 만들기', 'plus', 'createCourse'], ['/plans', '내 일정', 'calendar'], ['/settings', '내 정보', 'user']];
const visibleLinks = (links, flagIndex) => links.filter(link => !link[flagIndex] || enabled(link[flagIndex]));
const section = path => /^\/(community|explorers|journals)(\/|$)/.test(path) ? '/community' : /^\/courses\//.test(path) ? '/discover' : /^\/(trip|calendar)(\/|$)/.test(path) ? '/plans' : path;
const navigation = (path, mobile) => mobile
  ? visibleLinks(mobileLinks, 3).map(([href, name, symbol]) => `<a href="${href}"${section(path) === href ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${name}</span></a>`).join('')
  : visibleLinks(desktopLinks, 2).map(([href, name]) => `<a href="${href}"${section(path) === href ? ' aria-current="page"' : ''}>${name}</a>`).join('');
const memberMenu = `<div class="profile-menu"><button type="button" class="avatar-button" id="profileMenuButton" aria-haspopup="menu" aria-expanded="false" aria-controls="profileMenu">
  <span class="header-avatar" data-header-avatar aria-hidden="true">${icon('user')}</span><span class="sr-only">프로필 메뉴 열기</span></button>
  <div class="profile-dropdown" id="profileMenu" role="menu" aria-labelledby="profileMenuButton" hidden>
    <div class="profile-dropdown-head"><strong data-header-name>${BRAND.explorer}</strong><span data-header-email></span></div>
    <a role="menuitem" href="/plans">${icon('calendar')}내 일정</a><a role="menuitem" href="/settings">${icon('settings')}내 정보</a>
    <a role="menuitem" href="/my-log">${icon('log')}마이로그</a><a role="menuitem" href="/shipyard">${icon('anchor')}나의 배</a>
    <a role="menuitem" href="/operations" data-admin-link hidden>${icon('flag')}운영 관리</a>
    <button role="menuitem" type="button" data-signout>${icon('logout')}로그아웃</button></div></div>`;
const brand = (white = false) => `<img class="day-brand" src="${white ? BRAND.whiteLogo : BRAND.logo}" alt="${BRAND.name}" width="516" height="180">`;
const pages = {
  '/': ['home', HOME_TITLE],
  '/sailro': ['home', HOME_TITLE],
  '/discover': ['discover', brandTitle('코스 찾기')],
  '/my-log': ['saved', brandTitle('마이로그')],
  '/create-course': ['create', brandTitle('코스 만들기')],
  '/community': ['community',brandTitle('커뮤니티')],
  '/shipyard': ['shipyard',brandTitle('나의 조선소')],
  '/collection': ['collection',brandTitle('탐험 도감')],
  '/profile-settings': ['profile-settings',brandTitle('프로필 편집')],
  '/notifications': ['inbox',brandTitle('알림')],
  '/community/reports': ['reports',brandTitle('신고 검토')],
  '/operations': ['operations',brandTitle('운영 관리')],
  '/settings': ['settings',brandTitle('내 정보')],
  '/plans': ['sailro-plans',brandTitle('내 일정')],
  '/welcome': ['welcome',brandTitle('첫 출항 준비')],
  '/login': ['login',brandTitle('로그인')],
  '/signup': ['signup',brandTitle('회원가입')],
  '/forgot-password': ['forgot',brandTitle('비밀번호 찾기')],
  '/reset-password': ['reset',brandTitle('새 비밀번호 설정')],
  '/auth/verify-email': ['verify-email',brandTitle('이메일 인증')],
  '/auth/confirmed': ['confirmed',brandTitle('이메일 인증 완료')],
  '/auth/error': ['auth-error',brandTitle('인증 오류')],
};
// Member screens are rendered on the server and enhanced by /js/auth.bundle.js.
const memberPages = ['login','signup','forgot','reset','verify-email','confirmed','auth-error','welcome','settings'];
function renderPage(path, page, title, course, body = '') {
  const description = course?.description || HOME_DESCRIPTION;
  const canonical = absolute(path, siteUrl());
  const ogImage = absolute(course?.image || OG_IMAGE_PATH, siteUrl());
  const indexable = !memberPages.includes(page) && (page === 'home' || page === 'sailro-home' || page === 'discover' || page === 'journal' || page === 'explorer' || page === 'community' || page === 'document' || (page === 'detail' && course?.source === 'database') || page === 'sailro-course');
  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#F8FAFC"><title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${indexable ? 'index' : 'noindex'}, follow">
<link rel="canonical" href="${escapeHtml(canonical)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<meta property="og:site_name" content="${BRAND.name}"><meta property="og:locale" content="ko_KR"><meta property="og:type" content="website">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:image" content="${escapeHtml(ogImage)}">
${course?.image ? '' : `<meta property="og:image:alt" content="${BRAND.name} · ${BRAND.slogan}">`}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><meta name="twitter:image" content="${escapeHtml(ogImage)}">
${page === 'home' || page === 'sailro-home' ? `<script type="application/ld+json">${JSON.stringify(homeJsonLd(siteUrl()))}</script>` : ''}
<link rel="stylesheet" href="/css/daylog.css">
<link rel="stylesheet" href="/css/daylog-voyage.css">
<link rel="stylesheet" href="/css/daylog-community.css">
<link rel="stylesheet" href="/css/daylog-member.css">
<link rel="stylesheet" href="/css/daylog-editor.css">
<link rel="stylesheet" href="/css/daylog-story.css">
<link rel="stylesheet" href="/css/story.css">
<link rel="stylesheet" href="/css/sailro.css">
<script>try{const k=/^sb-.+-auth-token$/;if([localStorage,sessionStorage].some(s=>Object.keys(s).some(n=>k.test(n))))document.documentElement.dataset.auth='in'}catch(e){}</script>
<script type="module" src="/js/daylog/app.js"></script><script type="module" src="/js/sailro/app.js"></script><script src="/js/calendar-store.js" defer></script><script src="/js/auth.bundle.js" defer></script>
</head><body data-off="${offList()}">
<a class="skip-link" href="#main">본문으로 건너뛰기</a>
<header class="day-header${['login','signup','forgot','reset','verify-email','confirmed','auth-error'].includes(page) ? ' auth-header' : ''}"><div class="frame header-inner">
<a class="brand-link" href="/" aria-label="${BRAND.name} 홈">${brand()}</a>
<form class="header-search" action="/discover" role="search"><label class="sr-only" for="header-search">지역 또는 코스 검색</label>${icon('search')}<input id="header-search" name="q" type="search" placeholder="지역·코스 검색" maxlength="80" autocomplete="off"></form>
<nav class="desktop-nav" aria-label="주요 메뉴">${navigation(path, false)}</nav>
<div class="utilities">
<a class="icon-button region-shortcut" href="/discover#explore-search" aria-label="지역 검색">${icon('search')}</a>
<span class="auth-out"><a class="header-login" href="/login" data-login-link>로그인</a><a class="button primary header-signup" href="/signup">회원가입</a></span>
<span class="auth-in"><a class="icon-button saved-link" href="/my-log?tab=saved" aria-label="저장 목록">${icon('bookmark')}</a>
<a class="icon-button notification-link" href="/notifications" aria-label="알림">${icon('bell')}</a>${memberMenu}</span>
</div></div></header>
<main id="main" tabindex="-1" data-page="${page}" data-slug="${escapeHtml(course?.slug || '')}" data-story-video="${process.env.DAYLOG_STORY_VIDEO_ENABLED === '1'}">${body || `<div class="frame initial"><h1 class="sr-only">${escapeHtml(title)}</h1><p role="status">${page === 'not-found' ? '코스를 찾을 수 없습니다.' : `${BRAND.name} 콘텐츠를 불러오는 중입니다.`}</p></div>
<noscript><p class="frame">코스를 보려면 JavaScript를 켜주세요.</p></noscript>`}</main>
<footer class="day-footer"><div class="frame footer-inner"><div>${brand(true)}<p>${BRAND.introduction}</p></div><nav aria-label="하단 메뉴"><a href="/discover">코스 찾기</a><a href="/plans">내 일정</a>${enabled('eventSearch') ? '<a href="/explore">공연·전시 검색</a>' : ''}<a href="/events">공개 행사</a></nav>
<nav class="footer-policies" aria-label="정책"><a href="/terms">이용약관</a><a href="/privacy"><strong>개인정보 처리방침</strong></a><a href="/community-policy">커뮤니티 정책</a><a href="/location">위치 정보 안내</a><a href="/report-guide">신고 안내</a><a href="/contact">문의하기</a></nav></div></footer>
<nav class="mobile-nav" aria-label="모바일 메뉴">${navigation(path, true)}</nav>
<dialog id="schedule" class="day-dialog" aria-labelledby="schedule-title"><header><h2 id="schedule-title">일정에 추가</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header><form id="course-schedule"><p id="schedule-course"></p><label>방문 날짜<input name="date" type="date" required></label><p id="schedule-message" role="status"></p><button class="button primary" type="submit">이 날짜에 추가</button></form><a id="schedule-link" href="/calendar" hidden>내 일정에서 보기</a></dialog>
<dialog id="existing-voyage" class="day-dialog" aria-labelledby="existing-voyage-title"><header><h2 id="existing-voyage-title">이미 진행 중인 코스가 있어요</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header>
<p>진행 중인 코스를 이어서 하거나, 끝내고 새로 출발할 수 있어요.</p><div class="editor-bottom"><a id="existing-voyage-link" class="button primary" href="/my-log?tab=voyages">이어서 진행하기</a><button class="button secondary" type="button" data-replace-voyage>끝내고 새로 출발하기</button></div></dialog>
<dialog id="report-dialog" class="day-dialog" aria-labelledby="report-title"><header><h2 id="report-title">콘텐츠 신고</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header>
<form id="content-report" class="editor-fields"><label>사유<select required name="reason"><option value="">사유 선택</option><option value="spam">스팸 또는 광고</option><option value="abuse">괴롭힘 또는 부적절한 표현</option><option value="privacy">개인정보 침해</option><option value="other">기타</option></select></label>
<label>추가 설명<textarea name="detail" maxlength="500" rows="3"></textarea></label><p role="status" id="report-result"></p><button class="button primary" type="submit">신고 제출</button></form></dialog>
<div id="day-toast" role="status" aria-live="polite"></div>
</body></html>`;
}

daylogRouter.use('/api/daylog', communityApi);
daylogRouter.use('/api/daylog', voyageApi);
daylogRouter.use('/api/daylog', daylogApi);
daylogRouter.use('/api/daylog', opsApi);
daylogRouter.use('/api/daylog', memberApi);
daylogRouter.get(Object.keys(policies), (req, res) => {
  const path = req.path.replace(/\/$/, '');
  const policy = policies[path];
  res.set('Cache-Control', 'public, max-age=0, s-maxage=3600').type('html')
    .send(renderPage(path, 'document', brandTitle(policy.title), { description: policy.description }, policyBody(path)));
});
// Development-only design review hub (404 unless DAYLOG_DESIGN_REVIEW=1 outside production and Vercel).
daylogRouter.get('/design-review', (req, res, next) => {
  if (!reviewEnabled()) return next();
  res.set('Cache-Control', 'no-store').type('html').send(renderPage('/design-review', 'design-review', brandTitle('화면 검수'), undefined, reviewBody()));
});
daylogRouter.get('/index.html', (_req, res) => res.sendFile(legacyHome));
daylogRouter.get(Object.keys(pages), (req, res) => {
  // Keep published event save/favorite links and legacy calendar entry points working.
  if (req.path === '/' && req.query.detail) return res.sendFile(legacyHome);
  const path = req.path.toLowerCase().replace(/\/$/, '') || '/';
  if ((path === '/' || path === '/sailro') && enabled('validationHome')) {
    const today = seoulToday();
    return res.type('html').send(renderPage(path, 'sailro-home', SAILRO_HOME_TITLE, { description: SAILRO_HOME_DESCRIPTION }, homeBody({ range: weekRange(today), eventSearch: enabled('eventSearch') })));
  }
  const [page, title] = pages[path];
  const body = memberPages.includes(page) ? authPage(page, req.query) : page === 'sailro-plans' ? plansBody() : '';
  res.type('html').send(renderPage(path, page, title, undefined, body));
});
daylogRouter.get('/courses/:slug', async (req, res, next) => {
  // 세일로 운영 코스(data/courses/courses.json)는 서버에서 완성된 HTML과 코스별 공유 미리보기 태그를 만든다.
  const curated = findCourse(req.params.slug);
  const planned = recommendation(req.params.slug);
  if (planned) {
    try {
      const published = await publicCourse(req.params.slug);
      if (published?.official) {
        const path = '/courses/' + published.slug;
        res.set('Cache-Control', 'no-store');
        return res.type('html').send(renderPage(path, 'detail', brandTitle(published.title), {
          ...published, image: courseMeta(planned).image,
        }));
      }
    } catch { /* Keep the existing recommendation while database content is unavailable. */ }
  }
  if (curated || planned) {
    const item = curated || planned;
    res.set('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    const today = seoulToday();
    let departureUrl;
    if (item.voyageSlug && !expired(item, today) && !(item.event?.startDate > today)) {
      try {
        const linked = await publicCourse(item.voyageSlug);
        if (linked?.source === 'database') departureUrl = '/courses/' + encodeURIComponent(linked.slug) + '#course-departure';
      } catch {
        res.set('Cache-Control', 'no-store');
      }
    }
    return res.type('html').send(renderPage('/courses/' + item.slug, 'sailro-course', brandTitle(item.title), courseMeta(item), courseBody(item, { today, departureUrl })));
  }
  res.set('Cache-Control', 'no-store');
  try {
    const course = await publicCourse(req.params.slug);
    const path = course ? `/courses/${course.slug}` : '/discover';
    return res.status(course ? 200 : 404).type('html')
      .send(renderPage(path, course ? 'detail' : 'not-found', course ? brandTitle(course.title) : brandTitle('코스를 찾을 수 없습니다'), course));
  } catch {
    return res.status(503).type('html').send(renderPage('/discover', 'unavailable', brandTitle('코스에 연결할 수 없습니다')));
  }
});

// 세일로 운영 코스 출발(체크리스트). 진행 상태는 브라우저에 저장되므로 색인하지 않는다.
daylogRouter.get('/trip/:slug', (req, res) => {
  const course = findCourse(req.params.slug) || recommendation(req.params.slug);
  res.set('Cache-Control', 'no-store');
  if (!course) return res.status(404).type('html').send(renderPage('/plans', 'not-found', brandTitle('코스를 찾을 수 없습니다')));
  res.type('html').send(renderPage('/trip/' + course.slug, 'sailro-trip', brandTitle(course.title + ' 출발'), { slug: course.slug, description: course.summary }, tripBody(course)));
});
daylogRouter.get('/voyages/:id', (req, res) => {
  const { id } = req.params;
  const valid = uuidPattern.test(id);
  res.set('Cache-Control', 'no-store').status(valid ? 200 : 404).type('html')
    .send(renderPage('/voyages/' + encodeURIComponent(id), valid ? 'voyage' : 'journey-not-found', brandTitle('진행 중인 코스'), { slug: valid ? id : '' }));
});
daylogRouter.get('/journals/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const journal = await publicJournal(req.params.id);
    if (!journal) return res.status(404).type('html').send(renderPage('/discover', 'journey-not-found', brandTitle('항해일지를 찾을 수 없습니다')));
    const share = { slug: journal.id, description: journal.introduction || journal.courseTitle + ' 항해일지',
      image: journal.cover ? voyagePhotoUrl(journal.id, journal.cover, true) : null };
    res.type('html').send(renderPage('/journals/' + journal.id, 'journal', brandTitle(journal.title), share));
  } catch {
    res.status(503).type('html').send(renderPage('/discover', 'unavailable', brandTitle('항해일지를 불러올 수 없습니다')));
  }
});

daylogRouter.get('/explorers/:id', async (req,res) => {
  res.set('Cache-Control','no-store');
  try {
    const person=await publicExplorer(req.params.id);
    if (!person) return res.status(404).type('html').send(renderPage('/community','community-missing',brandTitle('프로필을 찾을 수 없습니다')));
    const meta={slug:person.id,description:person.introduction,image:person.avatar?avatarUrl(person.id,person.avatar):null};
    res.type('html').send(renderPage('/explorers/'+person.id,'explorer',brandTitle(displayBrandName(person.nickname)),meta));
  } catch {
    res.status(503).type('html').send(renderPage('/community','unavailable',brandTitle('프로필을 불러올 수 없습니다')));
  }
});
