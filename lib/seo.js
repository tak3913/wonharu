import { BRAND } from '../public/js/brand.js';

// Server-side SEO helpers: canonical URLs, robots.txt, sitemap.xml, index policy, JSON-LD and HTML pages.
// Only Supabase rows that are published with a verified venue reach these helpers (see lib/public-events.js).

export const SITE_NAME = BRAND.name;
export const SITE_SLOGAN = BRAND.slogan;
export const HOME_TITLE = `${SITE_NAME} — ${SITE_SLOGAN}`;
export const HOME_DESCRIPTION = BRAND.description;
export const DEFAULT_SITE_URL = 'https://duck-calender.vercel.app';
export const OG_IMAGE_PATH = BRAND.shareImage;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_DESCRIPTION = 20;
const SITEMAP_LIMIT = 50000;

export function siteUrl(value = process.env.SITE_URL) {
  try {
    const url = new URL(value || DEFAULT_SITE_URL);
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error();
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error();
    return url.origin;
  } catch { return DEFAULT_SITE_URL; }
}

export const absolute = (path, origin = siteUrl()) => new URL(path, `${origin}/`).href;
export const eventPath = event => `/events/${String(event.id).replace(/^db:/, '')}`;
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const isoDate = value => /^\d{4}\.\d{2}\.\d{2}$/.test(value || '') ? value.replaceAll('.', '-') : null;
const httpsUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; } };
const clip = (value, max) => { const text = String(value || '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max - 1)}…` : text; };
// JSON inside <script> must not be able to close the tag.
const jsonLd = data => JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const CATEGORY_LABELS = { performance: '공연', indoor_performance: '실내 공연', street_performance: '길거리 공연', festival: '축제', flea_market: '플리마켓' };
export const categoryLabel = event => CATEGORY_LABELS[event.category] || '공개 행사';
const STATUS_LABELS = { scheduled: '예정', changed: '일정 변경', cancelled: '취소', completed: '종료' };

// Thin pages are served to people but kept out of the index and the sitemap.
const EXPIRED_INDEX_DAYS = 30;
const shiftDate = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const spanDays = event => (Date.parse(`${isoDate(event.endDate)}T00:00:00Z`) - Date.parse(`${isoDate(event.startDate)}T00:00:00Z`)) / 86400000;

// Thin or long-finished pages are served to people but kept out of the index.
export function indexability(event, today = todayInSeoul()) {
  const missing = [];
  if (!event?.title) missing.push('title');
  if (!isoDate(event?.startDate)) missing.push('startDate');
  if (!isoDate(event?.endDate)) missing.push('endDate');
  if (!event?.venue) missing.push('venue');
  if (!event?.address) missing.push('address');
  if (String(event?.synopsis || '').trim().length < MIN_DESCRIPTION) missing.push('description');
  if (isoDate(event?.endDate) && isoDate(event.endDate) < shiftDate(today, -EXPIRED_INDEX_DAYS)) missing.push('expired');
  return { indexable: missing.length === 0, missing };
}

// Google asks for one Event per performance. A multi-day run without verified 회차 is not one event,
// so Event markup is limited to single-day events and short festivals (one continuous event).
export function eventMarkupAllowed(event) {
  if (!isoDate(event?.startDate) || !isoDate(event?.endDate)) return false;
  const days = spanDays(event);
  return days === 0 || (event.category === 'festival' && days <= 14);
}

// Google Event rich results also want a confirmed start time. KOPIS-style periods are dates only.
export function richResultCheck(event) {
  const base = indexability(event);
  const notes = [];
  if (!base.indexable) notes.push(`필수 정보 부족: ${base.missing.join(', ')}`);
  notes.push('시작 시각 미확인: 공연 기간(날짜)만 제공하며 회차 시간은 추정하지 않음');
  if (!httpsUrl(event?.posterUrl)) notes.push('대표 이미지 없음');
  const eventMarkup = eventMarkupAllowed(event);
  if (!eventMarkup) notes.push('여러 날 진행되는 공연·행사라 회차 정보 없이 Event 구조화 데이터를 넣지 않음');
  return { eligibleBasics: base.indexable && eventMarkup, eventMarkup, timeConfirmed: false, notes };
}

function eventType(event) {
  if (event.category === 'festival') return 'Festival';
  if (/연극|뮤지컬/.test(event.genre || '')) return 'TheaterEvent';
  if (/음악|클래식|국악|대중음악/.test(event.genre || '')) return 'MusicEvent';
  if (/무용|발레/.test(event.genre || '')) return 'DanceEvent';
  return 'Event';
}

export function eventJsonLd(event, origin = siteUrl()) {
  const url = absolute(eventPath(event), origin);
  const data = { '@context': 'https://schema.org', '@type': eventType(event), name: event.title, url };
  if (event.synopsis) data.description = clip(event.synopsis, 500);
  if (isoDate(event.startDate)) data.startDate = isoDate(event.startDate);
  if (isoDate(event.endDate)) data.endDate = isoDate(event.endDate);
  const status = { scheduled: 'https://schema.org/EventScheduled', cancelled: 'https://schema.org/EventCancelled' }[event.status];
  if (status) data.eventStatus = status;
  data.eventAttendanceMode = 'https://schema.org/OfflineEventAttendanceMode';
  if (event.venue) {
    data.location = { '@type': 'Place', name: event.venue };
    if (event.address) {
      data.location.address = { '@type': 'PostalAddress', streetAddress: event.address, addressCountry: 'KR' };
      if (event.regionName) data.location.address.addressRegion = event.regionName;
      if (event.area && event.area !== event.regionName) data.location.address.addressLocality = event.area;
    }
  }
  const image = httpsUrl(event.posterUrl);
  if (image) data.image = [image];
  // organizer / offers: no verified organizer or structured price in the DB, so they are intentionally omitted.
  return data;
}

export function breadcrumbJsonLd(items, origin = siteUrl()) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((item, index) => ({
    '@type': 'ListItem', position: index + 1, name: item.name, item: absolute(item.path, origin) })) };
}

export function homeJsonLd(origin = siteUrl()) {
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, alternateName: BRAND.koreanName, url: `${origin}/`, inLanguage: 'ko-KR', description: HOME_DESCRIPTION };
}

export function robotsTxt(origin = siteUrl()) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/auth/',
    'Disallow: /?detail=',
    'Disallow: /my-log',
    'Disallow: /create-course',
    'Disallow: /voyages/',
    'Disallow: /notifications',
    'Disallow: /profile-settings',
    'Disallow: /operations',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function sitemapXml(entries) {
  const body = entries.slice(0, SITEMAP_LIMIT).map(entry => `  <url><loc>${escapeHtml(entry.loc)}</loc>${entry.lastmod ? `<lastmod>${escapeHtml(entry.lastmod)}</lastmod>` : ''}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

const lastmod = value => { const time = Date.parse(value || ''); return Number.isFinite(time) ? new Date(time).toISOString() : null; };

export function sitemapEntries(events, origin = siteUrl(), today = todayInSeoul()) {
  const indexable = events.filter(event => indexability(event).indexable);
  const entries = [{ loc: `${origin}/` }, { loc: `${origin}/discover` }, { loc: `${origin}/explore` }];
  // /events lists only current and upcoming events, matching renderEventListPage's index rule.
  const current = indexable.filter(event => isoDate(event.endDate) >= today);
  if (current.length) {
    const newest = current.map(event => lastmod(event.updatedAt)).filter(Boolean).sort().at(-1);
    entries.push({ loc: absolute('/events', origin), lastmod: newest || null });
  }
  // Only current and upcoming events go in the sitemap; finished ones stay reachable but are not promoted.
  for (const event of current) entries.push({ loc: absolute(eventPath(event), origin), lastmod: lastmod(event.updatedAt) });
  return entries;
}

export const todayInSeoul = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

function layout({ title, description, canonical, robots, ogType = 'website', image, jsonLd: blocks = [], body, origin }) {
  const ogImage = image || absolute(OG_IMAGE_PATH, origin);
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#F8FAFC">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="${robots}">
${canonical ? `  <link rel="canonical" href="${escapeHtml(canonical)}">\n` : ''}  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:locale" content="ko_KR">
  <meta property="og:type" content="${ogType}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
${canonical ? `  <meta property="og:url" content="${escapeHtml(canonical)}">\n` : ''}  <meta property="og:image" content="${escapeHtml(ogImage)}">
${image ? '' : `  <meta property="og:image:alt" content="${SITE_NAME} · ${SITE_SLOGAN}">`}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImage)}">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="stylesheet" href="/css/refinements.css">
  <link rel="stylesheet" href="/css/detail.css">
  <link rel="stylesheet" href="/css/daylog-legacy.css">
${blocks.map(block => `  <script type="application/ld+json">${jsonLd(block)}</script>`).join('\n')}
</head>
<body>
  <div class="site-shell page-shell">
    <header class="site-header page-header">
      <a class="brand" href="/" aria-label="${SITE_NAME} 홈"><img class="daylog-logo" src="${BRAND.logo}" alt="${SITE_NAME}" width="516" height="180"></a>
      <nav class="page-nav" aria-label="주요 메뉴"><a href="/">홈</a><a href="/events">공개 행사</a></nav>
    </header>
    <main id="main">
${body}
    </main>
    <footer class="site-footer"><strong>${SITE_NAME}</strong><span>공연·전시 정보는 각 제공처에서 다시 확인하세요. 내 일정과 찜은 이 브라우저에 저장됩니다.</span><nav aria-label="사이트 링크"><a href="/">홈</a> · <a href="/events">공개 행사 목록</a></nav></footer>
  </div>
</body>
</html>
`;
}

const breadcrumbNav = items => `      <nav class="breadcrumb" aria-label="현재 위치"><ol>${items.map((item, index) => index === items.length - 1
  ? `<li aria-current="page">${escapeHtml(item.name)}</li>` : `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.name)}</a></li>`).join('')}</ol></nav>`;

export function renderEventPage(event, origin = siteUrl()) {
  const path = eventPath(event);
  const canonical = absolute(path, origin);
  const { indexable } = indexability(event);
  const label = categoryLabel(event);
  const period = event.startDate && event.endDate ? `${event.startDate} ~ ${event.endDate}` : '제공처에서 확인';
  const place = [event.regionName, event.area !== event.regionName ? event.area : null].filter(Boolean).join(' ');
  const description = clip([`${event.title}`, event.startDate && event.endDate ? `${period}` : null, event.venue, event.synopsis].filter(Boolean).join(' · '), 155);
  const crumbs = [{ name: '홈', path: '/' }, { name: '공개 행사', path: '/events' }, { name: event.title, path }];
  const image = httpsUrl(event.posterUrl);
  const facts = [
    ['기간', period], ['장소', event.venue], ['지역', place], ['주소', event.address], ['분류', [label, event.genre].filter(Boolean).join(' · ')],
    ['상태', STATUS_LABELS[event.status]], ['공연 시간', event.schedule], ['관람 시간', event.runtime], ['관람 연령', event.age], ['가격', event.price], ['출연', event.cast],
  ].filter(([, value]) => value);
  const links = (event.ticketLinks || []).filter(link => /^https?:\/\//.test(link.url || ''));
  const officialLinks = links.length ? `<p class="detail-links">${links.map(link => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(link.name || '공식 정보')}</a>`).join(' ')}</p>` : '';
  const detailId = encodeURIComponent(`db:${String(event.id).replace(/^db:/, '')}`);
  const body = `${breadcrumbNav(crumbs)}
      <article class="detail-page" aria-labelledby="eventTitle">
        <div class="detail-layout">
          <div class="detail-media${image ? '' : ' fallback'}">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(event.title)} 포스터" width="600" height="840" decoding="async" fetchpriority="high">` : '<span aria-hidden="true">✦</span>'}</div>
          <div class="detail-main">
            <span class="eyebrow">${escapeHtml(label)}</span>
            <h1 id="eventTitle">${escapeHtml(event.title)}</h1>
            <dl class="detail-facts">${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
            ${officialLinks}
            <div class="detail-actions">
              <a class="primary-button" href="/?detail=${detailId}&amp;action=save" rel="nofollow">내 달력에 담기</a>
              <a class="outline-button" href="/?detail=${detailId}&amp;action=favorite" rel="nofollow">♡ 찜하기</a>
            </div>
          </div>
        </div>
        ${event.synopsis ? `<section class="detail-section" aria-labelledby="aboutTitle"><h2 id="aboutTitle">소개</h2><p class="detail-text">${escapeHtml(event.synopsis)}</p></section>` : ''}
        <section class="detail-section" aria-labelledby="checkTitle"><h2 id="checkTitle">일정 확인 방법</h2>
          <p class="detail-text">표시된 날짜는 행사 기간입니다. 실제 회차 시간, 가격, 예매 가능 여부와 휴관일은 행사 주최 측 또는 공식 예매처에서 최종 확인하세요.</p>
          <p class="detail-source">출처: ${event.sourceName ? `${escapeHtml(event.sourceName)} · ` : ''}${SITE_NAME} 관리자가 검토해 게시한 행사 정보${event.canonicalId?.startsWith('kopis:') ? ' (원천 자료: 공연예술통합전산망 KOPIS)' : ''}</p>
        </section>
      </article>`;
  return {
    html: layout({ title: `${event.title} | ${place ? `${place} ` : ''}${label} 일정 - ${SITE_NAME}`, description, canonical,
      robots: indexable ? 'index, follow, max-image-preview:large' : 'noindex, follow', ogType: 'article', image, origin, body,
      jsonLd: [...(eventMarkupAllowed(event) ? [eventJsonLd(event, origin)] : []), breadcrumbJsonLd(crumbs, origin)] }),
    indexable,
  };
}

export function renderEventListPage(events, origin = siteUrl()) {
  const listed = events.filter(event => indexability(event).indexable);
  const crumbs = [{ name: '홈', path: '/' }, { name: '공개 행사', path: '/events' }];
  const items = events.map(event => {
    const place = [event.regionName, event.area !== event.regionName ? event.area : null, event.venue].filter(Boolean).join(' · ');
    return `<li class="listing-item"><a href="${escapeHtml(eventPath(event))}"><span class="eyebrow">${escapeHtml(categoryLabel(event))}</span><h2>${escapeHtml(event.title)}</h2><p>${escapeHtml(event.startDate || '')} ~ ${escapeHtml(event.endDate || '')}</p><p>${escapeHtml(place)}</p></a></li>`;
  }).join('');
  const body = `${breadcrumbNav(crumbs)}
      <section class="detail-page" aria-labelledby="listTitle">
        <span class="eyebrow">PUBLISHED EVENTS</span>
        <h1 id="listTitle">서울·경기·인천 공개 행사 일정</h1>
        <p class="detail-text">${SITE_NAME} 관리자가 장소와 지역을 확인해 게시한 진행 중·예정 행사입니다. 날짜를 골라 내 달력에 담으려면 각 행사 페이지에서 ‘내 달력에 담기’를 누르세요.</p>
        ${events.length ? `<ul class="listing">${items}</ul>` : '<p class="empty-note">현재 게시된 진행 중·예정 행사가 없습니다. 홈에서 KOPIS 공연과 문화포털 전시를 둘러보세요.</p>'}
        <p><a class="outline-button" href="/">홈에서 공연·전시 둘러보기</a></p>
      </section>`;
  return {
    html: layout({ title: `서울·경기·인천 공개 행사 일정 - ${SITE_NAME}`, description: `${SITE_NAME}에서 장소를 확인한 서울·경기·인천 공연·축제 일정을 날짜와 장소별로 찾아보세요.`,
      canonical: absolute('/events', origin), robots: listed.length ? 'index, follow' : 'noindex, follow', origin, body,
      jsonLd: [breadcrumbJsonLd(crumbs, origin)] }),
    indexable: listed.length > 0,
  };
}

export function renderStatusPage(status, origin = siteUrl()) {
  const notFound = status === 404;
  const body = `      <section class="detail-page status-page" aria-labelledby="statusTitle">
        <span class="eyebrow">${notFound ? 'NOT FOUND' : 'TEMPORARY ERROR'}</span>
        <h1 id="statusTitle">${notFound ? '행사를 찾을 수 없습니다' : '잠시 후 다시 시도해주세요'}</h1>
        <p class="detail-text">${notFound ? '삭제되었거나 아직 공개되지 않은 행사입니다.' : '행사 정보를 불러오지 못했습니다. 잠시 후 새로고침해주세요.'}</p>
        <p><a class="primary-button" href="/">홈으로 이동</a> <a class="outline-button" href="/events">공개 행사 목록</a></p>
      </section>`;
  return layout({ title: `${notFound ? '페이지를 찾을 수 없습니다' : '일시적인 오류'} - ${SITE_NAME}`, description: HOME_DESCRIPTION,
    robots: 'noindex, follow', origin, body });
}
