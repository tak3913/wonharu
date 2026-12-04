import { track } from '../sailro/track.js';
import { viewSource } from '../sailro/course.js';
import { BRAND, brandTitle, displayBrandName } from '../brand.js';
import { voyagePhotoUrl } from './config.js';
import { icon } from './icons.js';
import { boatImage } from './voyage-map.js';
import { renderMap, directionsLink, mountMap } from './map.js';
import { closeStory, playStory } from './story-launch.js';
import { request } from './api.js';
import { boatPanel, mountPublicJournal, mountVoyage, voyageList } from './voyage.js';
import { connectJournalSocial, feedAction, homeJournals, mountCommunity } from './community.js';

const main = document.querySelector('#main');
const page = main.dataset.page;
const $ = id => document.getElementById(id);
const asset = name => `/assets/daylog/${name}`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const safeImage = value => {
  if (typeof value !== 'string' || !value) return asset('photo-fallback.svg');
  if (/^\/(assets|api\/daylog\/(?:images|photos))\/[\w./-]+$/.test(value)
    || /^\/api\/daylog\/journals\/[a-f0-9-]+\/photos\/[a-f0-9-]+\.webp$/.test(value)
    || value.startsWith('blob:' + location.origin + '/')) return escape(value);
  try { const url = new URL(value); if (url.protocol === 'https:') return escape(url.href); } catch { /* Use the placeholder. */ }
  return asset('photo-fallback.svg');
};
const params = new URLSearchParams(location.search);
const state = {
  region: params.get('region') || '', category: params.get('category') || '',
  duration: '', stops: '', sort: 'popular', recommendation: 'seongsu', spotCategory: '', userId: null, keyword: params.get('q') || '',
};
const categoryAll = { id: '', name: '전체', icon: 'tiles' };
const courseHref = course => `/courses/${encodeURIComponent(course.slug)}`;
const localDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
let catalog;
let scheduleCourse;
let recommendationsRequest;
let toastTimer;
let editorCleanup, voyageCleanup, voyageAccount, voyageAccountError, startingVoyage = false, voyageIntent;
let communityCleanup, detailCleanup, reportTarget;
let openedCourse = false;
const communityPages = ['community','shipyard','collection','profile-settings','inbox','reports','explorer','operations'];
const protectedCommunity = ['shipyard','collection','profile-settings','inbox','reports','operations'];
const awaitsAuth = () => authReady() ? Promise.resolve() : new Promise(resolve => window.addEventListener('duck-auth-changed',resolve,{once:true}));
let authEpoch = 0, reactions = { like: [], bookmark: [] }, logTab = params.get('tab') || 'created';
let myLog, logError, reactionsError;
const pendingReactions = new Set();
const authReady = () => window.daylogAuth?.token() !== undefined;
// Login lives on its own page; ?next brings the member back here afterwards (validated by safeReturnPath).
const loginHref = (reason = 'required') => '/login?reason=' + reason + '&next=' + encodeURIComponent(location.pathname + location.search + location.hash);
const showLogin = () => location.assign(loginHref());
window.addEventListener('daylog-session-expired', () => { if (state.userId) location.assign(loginHref('expired')); });

const region = id => catalog.regions.find(item => item.id === id);
const theme = id => catalog.categories.find(item => item.id === id);
const course = slug => catalog.courses.find(item => item.slug === slug);
const minutes = value => !value ? '시간 미확인' : `${value >= 60 ? Math.floor(value / 60) + '시간' : ''}${value % 60 ? ' ' + value % 60 + '분' : ''}`.trim();
const searchParams = () => {
  const selected = new URLSearchParams();
  if (state.region) selected.set('region', state.region);
  if (state.category) selected.set('category', state.category);
  if (state.keyword) selected.set('q', state.keyword);
  return selected.size ? '?' + selected : '';
};
const photo = (url, alt = '', loading = 'lazy') => `<img src="${safeImage(url)}" alt="${escape(alt)}" loading="${loading}" decoding="async">`;
const placeCount = item => `장소 ${item.stops.length}곳`;
const stat = (symbol, label, value) => `<span>${icon(symbol)}<span class="sr-only">${label} </span>${value}</span>`;
const metric = (symbol, value, label) => `<div>${icon(symbol)}<strong>${value}</strong><small>${label}</small></div>`;
const badge = label => `<span class="badge">${escape(label)}</span>`;
const sourceBadge = item => item.source === 'mock' ? badge('샘플 코스') : item.official ? `<span class="badge official-badge">${BRAND.name} 공식 추천</span>` : '';
const sectionTitle = (title, description, link = '') => `<div class="section-heading"><div><h2>${title}</h2><p>${description}</p></div>${link}</div>`;
const browseLink = (label = '모두 보기') => `<a class="text-link" href="/discover${searchParams()}">${label}</a>`;
const empty = (title, description, action = '') => `<div class="empty"><img src="${asset('compass.svg')}" alt="" width="40" height="40"><h2>${title}</h2><p>${description}</p>${action}</div>`;
const skeleton = () => `<div class="card-grid skeleton-grid" aria-hidden="true">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
const isMarked = (type, slug) => reactions[type].includes(slug);
const buttonLabels = { bookmark: ['저장', '저장됨'], like: ['좋아요', '좋아요 취소'] };
function reactionButton(type, item, compact = false) {
  const pressed = isMarked(type, item.slug);
  const label = buttonLabels[type][Number(pressed)];
  return `<button type="button" class="${compact ? 'card-bookmark icon-button' : 'button secondary'} reaction ${type}" data-reaction="${type}" data-course="${escape(item.slug)}" aria-pressed="${pressed}" aria-label="${escape(item.title)} ${label}">${icon(type === 'like' ? 'heart' : type)}${compact ? '' : `<span>${label}</span>`}</button>`;
}
function categoryFilter() {
  return [categoryAll, ...catalog.categories].map(({ id, name, icon: symbol }) =>
    `<button type="button" class="category-button" data-category="${id}" aria-pressed="${id === state.category}">${icon(symbol)}${name}</button>`).join('');
}
function courseCard(item, fresh = false) {
  return `<article class="course-card"><div class="card-image">${photo(item.image)}${fresh ? '<span class="new-label">새 코스</span>' : ''}</div>
  <div class="card-content"><p class="card-region">${icon('pin')}${escape(region(item.region)?.name)}${item.source === 'mock' ? '<span class="sample-label">샘플</span>' : ''}</p>
  <h3><a class="card-link" href="${courseHref(item)}">${escape(item.title)}</a></h3>
  <div class="card-stats">${stat('flag', '방문 장소', placeCount(item))}${stat('clock', '소요 시간', minutes(item.duration))}</div>
  <div class="card-reactions">${stat('heart', '좋아요', `<b data-like-count="${escape(item.slug)}">${item.likes}</b>`)}${stat('bookmark', '저장 수', `<b data-bookmark-count="${escape(item.slug)}">${item.bookmarks ?? 0}</b>`)}${item.source === 'database' ? stat('flag', '완주', item.completions ?? 0) : ''}</div>
  </div>${reactionButton('bookmark', item, true)}</article>`;
}
function grid(items, fresh = false) {
  return `<div class="card-grid">${items.map(item => courseCard(item, fresh)).join('')}</div>`;
}
function inRegion(item, chosen) {
  if (!chosen) return true;
  let current = region(item.region);
  while (current) {
    if (current.id === chosen) return true;
    current = region(current.parent);
  }
  return false;
}
const popularScore = item => item.likes + (item.bookmarks || 0) + (item.source === 'database' ? item.completions || 0 : 0);
const popularity = (left, right) => popularScore(right) - popularScore(left);
const latest = (left, right) => right.publishedAt.localeCompare(left.publishedAt);
function matching() {
  return catalog.courses.filter(item => inRegion(item, state.region) && (!state.category || item.themes.includes(state.category))
    && (!state.keyword || [item.title, item.description, region(item.region)?.name, ...(item.tags || []), ...item.stops.map(stop => stop.name)]
      .some(text => text?.toLocaleLowerCase('ko').includes(state.keyword.toLocaleLowerCase('ko')))));
}
function updateQuery() {
  history.replaceState(null, '', location.pathname + searchParams() + location.hash);
}
function regionSearch(id) {
  return `<form class="region-search" id="${id}" role="search"><label class="sr-only" for="${id}-input">서울 지역 검색</label>
  <span class="search-pin">${icon('pin')}</span><input id="${id}-input" type="search" role="combobox" aria-autocomplete="list" aria-controls="${id}-options" aria-expanded="false" autocomplete="off" placeholder="서울, 성수, 연남동 등 지역 검색">
  <button class="button primary" type="submit" aria-label="지역 검색">${icon('search')}<span>지역 검색</span></button><div class="search-popup" id="${id}-options" role="listbox" aria-label="추천 지역" hidden></div><p class="sr-only" role="status"></p></form>`;
}
function connectSearch(id) {
  const form = $(id);
  const input = form.querySelector('input');
  const list = form.querySelector('[role="listbox"]');
  const status = form.querySelector('[role="status"]');
  let options = [];
  let active = -1;
  const normalize = value => value.trim().toLocaleLowerCase('ko').replace(/\s/g, '');
  const matches = query => catalog.regions.filter(item => [item.name, ...(item.aliases || [])].some(name => normalize(name).includes(query)));
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const update = () => {
    const query = normalize(input.value);
    options = query ? matches(query).slice(0, 9) : ['1100000000', 'seongsu', 'yeonnam', 'ikseon', 'hongdae', 'jamsil'].map(region);
    active = -1;
    input.removeAttribute('aria-activedescendant');
    list.innerHTML = options.length ? options.map(item => `<div id="${id}-${item.id}" aria-selected="false" role="option" data-region-option="${item.id}">${icon('pin')}<strong>${escape(item.name)}</strong><small>${escape(region(item.parent)?.name || '서울특별시')}</small></div>`).join('') : '<p>일치하는 서울 지역이 없습니다.</p>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    status.textContent = options.length ? `추천 지역 ${options.length}곳` : '일치하는 서울 지역이 없습니다.';
  };
  const choose = item => {
    state.region = item?.id || '';
    sync();
    close();
    input.focus();
    close();
    refresh();
  };
  const sync = () => { input.value = region(state.region)?.name || ''; };
  input.addEventListener('input', update);
  input.addEventListener('focus', update);
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { close(); return; }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    if (list.hidden) update();
    if (!options.length) return;
    active = active === -1 ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
      : (active + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
    const option = list.children[active];
    for (const child of list.children) child.setAttribute('aria-selected', String(child === option));
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  });
  form.addEventListener('focusout', event => { if (!form.contains(event.relatedTarget)) close(); });
  list.addEventListener('pointerdown', event => { if (event.target.closest('[data-region-option]')) event.preventDefault(); });
  list.addEventListener('click', event => {
    const option = event.target.closest('[data-region-option]');
    if (option) choose(region(option.dataset.regionOption));
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = normalize(input.value);
    const selected = active >= 0 ? options[active] : matches(query).find(item => [item.name, ...(item.aliases || [])].some(name => normalize(name) === query)) || matches(query)[0];
    if (!query) return choose(null);
    if (selected) return choose(selected);
    update();
    input.focus();
  });
  sync();
  return sync;
}
let syncSearch = () => {};
function feature(item, picked) {
  const title = state.category && state.category !== 'date' ? `오늘의 ${theme(state.category).name} 추천`
    : item.themes.includes('date') ? '오늘의 가장 핫한 데이트' : `${region(item.region).name} 추천 코스`;
  // Operator picks must never read as a popularity ranking.
  const basis = picked ? `${BRAND.name} 운영자가 고른 추천 코스예요. 인기 순위가 아닙니다.`
    : item.source === 'database' ? '좋아요, 저장, 완주 수를 합산한 실제 반응 기준이에요.' : '한나절을 보낼 코스를 골라봤어요.';
  return `<section class="content-section">
  ${sectionTitle(title + (picked ? ' <span class="badge pick-badge">운영자 추천</span>' : ''), basis)}
  <article class="featured">
    <div class="featured-photo">${photo(item.image, '', 'eager')}<div class="featured-caption"><span>${icon('pin')} 서울 · ${escape(region(item.region)?.name)}</span><h3>${escape(item.title)}</h3></div></div>
    <div class="feature-copy"><div class="tag-row">${sourceBadge(item)}${item.themes.map(id => badge(theme(id)?.name)).join('')}</div><p>${escape(item.description)}</p>
    <div class="feature-stops"><img src="${asset('sailboat.svg')}" width="35" height="35" alt="출발"><ol aria-label="방문 순서">${item.stops.map((stop, index) => `<li><span>${index + 1}</span><strong>${escape(stop.name)}</strong></li>`).join('')}</ol></div>
    <div class="feature-stats">${stat('heart', '좋아요', `<b data-like-count="${escape(item.slug)}">${item.likes}</b>`)}${stat('bookmark', '저장 수', `<b data-bookmark-count="${escape(item.slug)}">${item.bookmarks ?? 0}</b>`)}${item.source === 'database' ? stat('flag', '완주', item.completions ?? 0) : ''}${stat('clock', '소요 시간', minutes(item.duration))}</div>
    <a class="button primary" href="${courseHref(item)}">코스 상세 보기</a></div>
  </article></section>`;
}
function home() {
  main.innerHTML = `<section class="hero"><div class="frame hero-inner"><div class="hero-copy"><p class="eyebrow"><img src="${asset('compass.svg')}" alt=""> ${BRAND.introduction}</p><h1>오늘은 어디로<br class="mobile-break"> 떠나볼까요?</h1><p class="hero-slogan">${BRAND.slogan}</p><p class="hero-description">${BRAND.description}</p>${regionSearch('home-search')}</div>
  <div class="hero-art" aria-hidden="true"><img class="hero-route" src="${asset('dotted-route.svg')}" alt=""><img class="hero-boat" src="${asset('sailboat.svg')}" alt=""><img class="hero-compass" src="${asset('compass.svg')}" alt=""><img class="hero-wave" src="${asset('wave-pattern.svg')}" alt=""><span class="hero-star one">✦</span><span class="hero-star two">✧</span></div>
  </div></section>
  <div class="frame home-content"><div id="home-notice"></div><div id="home-intro"></div><nav id="home-categories" class="category-strip" aria-label="코스 테마">${categoryFilter()}</nav>
  <div id="home-voyage"></div><div id="home-sections"></div>
  <section class="content-section recommendations"><div class="section-heading"><div><h2 id="region-heading"></h2><p>확인 날짜와 출처가 있는 장소와 주변 공개 행사</p></div><label><span class="sr-only">장소 추천 지역</span><select id="recommendation-region">${regionOptions('neighborhood', state.recommendation)}</select></label></div>
  <div class="editor-actions spot-categories" role="group" aria-label="장소 분류">${spotCategories.map(([id, name]) => `<button class="button ${state.spotCategory === id ? 'primary' : 'secondary'}" type="button" data-spot-category="${id}" aria-pressed="${state.spotCategory === id}">${name}</button>`).join('')}</div>
  <div id="recommendation-content"></div></section><div id="next-explore"></div><div id="home-journals"></div></div>`;
  syncSearch = connectSearch('home-search');
  $('recommendation-region').addEventListener('change', event => { state.recommendation = event.target.value; loadRecommendations(); });
  renderHomeVoyage();
  renderHomeSections();
  loadRecommendations();
  renderIntro();
  void loadNotices();
  void discoverCommunity();
  if (params.get('deleted') === '1') toast('계정과 데이터를 삭제했습니다. 이용해주셔서 감사합니다.');
}
const introKey = 'daylog:intro-dismissed';
const storageGet = key => { try { return localStorage.getItem(key); } catch { return null; } };
const storageSet = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private mode keeps the intro per visit. */ } };
// First-visit introduction. Signed-in users and anyone who closed it once do not see it again.
function renderIntro() {
  const target = $('home-intro');
  if (!target) return;
  const boat = voyageAccount?.boat;
  if (state.userId && boat && boat.name === '나의 첫 돛단배' && !voyageAccount.voyages.length && storageGet(introKey + ':boat') !== '1') {
    target.innerHTML = `<section class="community-panel onboarding boat-setup"><img src="${asset('personal-boat.svg')}" alt="" width="64" height="64"><div><h2>나만의 배를 준비해볼까요?</h2>
      <p>항해에 함께할 배의 이름과 모양을 정하면 지도와 항해일지에 그대로 남아요. 나중에 바꿔도 괜찮아요.</p></div>
      <div class="editor-actions"><a class="button primary" href="/shipyard">조선소로 가기</a><button class="button secondary" type="button" data-intro-close="boat">다음에</button></div></section>`;
    return;
  }
  if (state.userId || storageGet(introKey) === '1') { target.innerHTML = ''; return; }
  const steps = ['다른 사람의 하루를 발견해요', '마음에 드는 항로를 골라요', '나만의 배로 탐험해요', '사진과 추억을 기록해요', '항해일지를 완성해요'];
  target.innerHTML = `<section class="community-panel onboarding" aria-labelledby="intro-title"><div><p class="eyebrow">처음 오셨나요?</p><h2 id="intro-title">${BRAND.name}는 하루 코스를 항해처럼 기록하는 곳이에요</h2></div>
    <ol class="intro-steps">${steps.map((text, index) => `<li><span>${index + 1}</span>${text}</li>`).join('')}</ol>
    <p class="inline-note">공개 코스와 항해일지는 로그인 없이 볼 수 있어요. 위치 권한은 방문을 기록할 때 원하는 경우에만 요청해요.</p>
    <div class="editor-actions"><a class="button primary" href="/discover">코스 둘러보기</a><button class="button secondary" type="button" data-intro-close="intro">닫기</button></div></section>`;
}
async function loadNotices() {
  const target = $('home-notice');
  try {
    const { items } = await request('/notices');
    if (!target?.isConnected || !items.length) return;
    const [notice] = items;
    target.innerHTML = `<details class="notice-banner"><summary><span class="badge">공지</span> ${escape(notice.title)}</summary><p>${escape(notice.body).replace(/\n/g, '<br>')}</p></details>`;
  } catch { /* Notices are optional. */ }
}
async function discoverCommunity() {
  const epoch=authEpoch;
  const all=await Promise.allSettled([request('/community/feed'),state.userId ? request('/community/account') : null]);
  if (authEpoch!==epoch || !$('home-journals')) return;
  if (all[0].status==='fulfilled') homeJournals($('home-journals'),all[0].value.items,catalog);
  const collection=all[1].status==='fulfilled'&&all[1].value;
  if (collection) {
    const candidates=collection.stamps.filter(stamp=>!stamp.acquiredAt);
    const course=catalog.courses.find(item=>candidates.some(stamp=>inRegion(item,stamp.id)));
    $('next-explore').innerHTML=course ? `<section class="community-panel next-explore"><h2>나의 다음 탐험 추천</h2><p>${escape(region(course.region).name)}의 새 항로</p><a class="button secondary" href="${courseHref(course)}">${escape(course.title)}</a></section>` : '';
  }
}

const activeVoyage = () => voyageAccount?.voyages.find(item => ['in_progress','paused'].includes(item.status));
function renderHomeVoyage() {
  const target = $('home-voyage');
  if (!target) return;
  const item = activeVoyage();
  target.innerHTML = item ? `<section class="home-voyage"><img src="${asset('personal-boat.svg')}" alt=""><div><p class="eyebrow">${item.status === 'paused' ? '잠시 멈춘 코스' : '진행 중인 코스'}</p>
    <h2>${escape(item.title)}</h2><p>${item.visited}/${item.total}곳 방문</p></div><a class="button primary" href="/voyages/${item.id}">이어서 진행하기</a></section>` : '';
}
function renderHomeSections() {
  const items = matching();
  const popular = [...items].sort(popularity);
  const picks = items.filter(item => item.featured).sort((left, right) => (right.featurePriority || 0) - (left.featurePriority || 0));
  const pick = picks.find(item => item.themes.includes('date')) || picks[0];
  const featured = pick || popular.find(item => item.slug === catalog.featuredSlug) || popular.find(item => item.themes.includes('date')) || popular[0];
  for (const button of $('home-categories').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.category === state.category));
  $('home-sections').innerHTML = items.length ? `${feature(featured, Boolean(pick))}
  <section class="content-section">${sectionTitle('지금 인기 있는 코스', '좋아요, 저장, 완주가 많은 코스를 둘러보세요.', browseLink())}${grid(popular.slice(0, 4))}</section>
  <section class="content-section">${sectionTitle('새로 올라온 코스', '최근에 등록된 코스를 만나보세요.', browseLink())}${grid([...items].sort(latest).slice(0, 4), true)}</section>
  <section class="content-section">${sectionTitle('테마별 추천 코스', '오늘의 기분과 함께하는 사람에 맞춰 골라보세요.')}<div class="theme-grid">${catalog.categories.map(item => {
    const target = new URLSearchParams({ category: item.id }); if (state.region) target.set('region', state.region);
    return `<a href="/discover?${target}">${icon(item.icon)}<strong>${item.name}</strong><span>${items.filter(entry => entry.themes.includes(item.id)).length}개 코스</span></a>`;
  }).join('')}</div></section>` : empty('이 지역과 테마에 맞는 코스가 없어요', '다른 지역이나 테마를 선택해 보세요.', '<button class="button secondary" type="button" data-reset>필터 초기화</button>');
}
function regionOptions(type, selected = '') {
  return catalog.regions.filter(item => !type || item.type === type)
    .map(item => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${escape(item.name)}</option>`).join('');
}
const spotCategories = [['', '전체'], ['exhibition', '전시회·공연'], ['food', '음식점'], ['cafe', '카페'], ['unique', '이색데이트'], ['shop', '소품샵'], ['walk', '산책 명소']];
const spotNames = Object.fromEntries(spotCategories);
const sourceNames = { tourapi: '한국관광공사 TourAPI', manual: `${BRAND.name} 직접 확인`, kopis: 'KOPIS', seoul_open_data: '서울 열린데이터광장', official_site: '공식 홈페이지' };
const kakaoLink = spot => Number.isFinite(Number(spot.latitude)) && spot.latitude !== null
  ? `https://map.kakao.com/link/map/${encodeURIComponent(spot.name)},${spot.latitude},${spot.longitude}`
  : `https://map.kakao.com/link/search/${encodeURIComponent(spot.name + ' ' + spot.address)}`;
let spotItems = [];
function spotCard(spot) {
  const media = spot.image ? `<figure class="spot-media"><img src="${escape(spot.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><figcaption>${escape(spot.imageCredit)}</figcaption></figure>`
    : `<div class="spot-media spot-placeholder" aria-hidden="true">${icon('pin')}</div>`;
  return `<article class="spot-card">${media}<div><small>${escape(spotNames[spot.category] || '')}</small><h3>${escape(spot.name)}</h3>
    ${spot.summary ? `<p>${escape(spot.summary)}</p>` : ''}<p class="spot-address">${escape(spot.address)}</p>
    <p class="spot-source">${escape(sourceNames[spot.source] || spot.source)} · ${escape(spot.verifiedOn)} 확인${spot.endsOn ? ` · ${escape(spot.endsOn)}까지` : ''}${spot.sourceUrl ? ` · <a href="${escape(spot.sourceUrl)}" target="_blank" rel="noopener noreferrer">출처</a>` : ''}</p>
    <div class="editor-actions"><button class="button secondary" type="button" data-spot-save="${spot.id}" aria-pressed="${spot.saved}">${spot.saved ? '저장됨' : '저장'}</button>
    <button class="button secondary" type="button" data-spot-add="${spot.id}">코스에 추가</button>
    <a class="button secondary" href="${kakaoLink(spot)}" target="_blank" rel="noopener noreferrer">카카오맵</a></div></div></article>`;
}
function loadRecommendations() {
  recommendationsRequest?.abort();
  const controller = new AbortController();
  recommendationsRequest = controller;
  const selection = region(state.recommendation);
  const district = region(selection.parent);
  const category = state.spotCategory || '';
  $('region-heading').textContent = `${selection.name}에서 발견하기`;
  for (const button of document.querySelectorAll('[data-spot-category]')) {
    const active = button.dataset.spotCategory === category;
    button.className = 'button ' + (active ? 'primary' : 'secondary');
    button.setAttribute('aria-pressed', String(active));
  }
  const places = catalog.courses.filter(item => item.region === selection.id).flatMap(item => item.stops.map(stop => ({ item, stop }))).slice(0, 4);
  const content = $('recommendation-content');
  const showEvents = !category || category === 'exhibition';
  content.innerHTML = `<div id="spot-results" class="spot-grid" aria-live="polite"><p class="inline-note">추천 장소를 불러오는 중입니다.</p></div>
  ${showEvents ? `<div class="local-events"><h3>${escape(district.name)} 공개 행사</h3><div id="local-event-results" aria-live="polite"><p>행사를 불러오는 중입니다.</p></div><a class="text-link" href="/explore?region=seoul&amp;districtCode=${district.id}">공연·전시 검색</a></div>` : ''}`;
  const spotOutput = $('spot-results');
  const query = new URLSearchParams({ region: selection.id });
  if (category) query.set('category', category);
  request('/spots?' + query, { signal: controller.signal })
    .then(({ items }) => {
      spotItems = items;
      spotOutput.innerHTML = items.length ? items.map(spotCard).join('')
        : places.length && !category ? `<div class="recommendation-grid">${places.map(({ item, stop }) => `<a href="${courseHref(item)}">${photo(stop.image)}<span><small>${escape(stop.kind)}${item.source === 'mock' ? ' · 샘플 장소' : ''}</small><strong>${escape(stop.name)}</strong></span></a>`).join('')}</div>`
        : '<p class="inline-note">이 지역과 분류에 확인된 추천 장소가 아직 없어요.</p>';
    })
    .catch(() => { if (!controller.signal.aborted) spotOutput.innerHTML = '<p class="inline-note">추천 장소를 불러오지 못했어요.</p>'; });
  if (!showEvents) return;
  const output = $('local-event-results');
  fetch(`/api/events?region=seoul&districtCode=${district.id}&upcoming=1&pageSize=3`, { signal: controller.signal })
    .then(response => { if (!response.ok) throw new Error(); return response.json(); })
    .then(({ events }) => { output.innerHTML = events.length ? `<ul>${events.map(item => `<li><a href="/events/${encodeURIComponent(item.id.replace(/^db:/, ''))}">${escape(item.title)}</a></li>`).join('')}</ul>` : '<p>현재 확인할 수 있는 공개 행사가 없습니다.</p>'; })
    .catch(() => { if (!controller.signal.aborted) output.innerHTML = '<p>공개 행사를 불러오지 못했습니다.</p><button type="button" data-retry-events>다시 시도</button>'; });
}
const durationOptions = [['', '전체 시간'], ['0-120', '2시간 이하'], ['121-240', '2–4시간'], ['241-9999', '4시간 초과']];
const stopOptions = [['', '전체 장소 수'], ['1-2', '1–2곳'], ['3-3', '3곳'], ['4-9999', '4곳 이상']];
const sortOptions = [['popular', '인기순'], ['recent', '최신순']];
const selectOptions = values => values.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
function discover() {
  main.innerHTML = `<section class="discovery-intro"><div class="frame"><p class="eyebrow"><img src="${asset('compass.svg')}" alt=""> 코스 찾기</p><h1>서울에서 갈 코스를 찾아보세요</h1><p class="subhead">가보고 싶은 동네와 함께할 사람을 골라보세요.</p>${regionSearch('explore-search')}<a class="text-link explore-community" href="/community">커뮤니티 항해일지 보기</a></div></section>
  <div class="frame explore-layout">
  <div class="filter-slot"><form id="filters" class="filters">
  <h2>상세 필터</h2>
  <label>지역<select name="region"><option value="">서울 전체</option><optgroup label="자치구">${regionOptions('district')}</optgroup><optgroup label="상권">${regionOptions('neighborhood')}</optgroup></select></label>
  <label>테마<select name="category"><option value="">전체 테마</option>${selectOptions(catalog.categories.map(item => [item.id, item.name]))}</select></label>
  <label>예상 소요 시간<select name="duration">${selectOptions(durationOptions)}</select></label>
  <label>방문 장소 수<select name="stops">${selectOptions(stopOptions)}</select></label>
  <button class="button secondary" type="button" data-reset>필터 초기화</button></form></div>
  <section class="explore-results" aria-labelledby="results-title"><div class="result-header"><h2 id="results-title">서울 코스 <span id="result-count" aria-live="polite"></span></h2>
  <div><button type="button" class="button secondary mobile-filter" data-open="filter-dialog">${icon('filter')} 필터</button>
  <label><span class="sr-only">정렬 순서</span><select id="course-sort">${selectOptions(sortOptions)}</select></label></div></div>
  <label class="course-keyword">코스 검색<input id="course-keyword" type="search" maxlength="80" value="${escape(state.keyword)}" placeholder="코스 제목, 장소, 태그"></label>
  <div id="course-results"></div></section></div>
  <dialog class="day-dialog filter-dialog" id="filter-dialog" aria-labelledby="filter-title"><header><h2 id="filter-title">코스 필터</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header><div id="dialog-filter-slot"></div><button type="button" class="button primary" data-dismiss>결과 보기</button></dialog>`;
  syncSearch = connectSearch('explore-search');
  $('course-keyword').addEventListener('input', event => { state.keyword = event.target.value.trim(); refresh(); });
  const filters = $('filters');
  filters.addEventListener('submit', event => event.preventDefault());
  filters.addEventListener('change', event => { state[event.target.name] = event.target.value; syncSearch(); refresh(); });
  $('course-sort').addEventListener('change', event => { state.sort = event.target.value; renderResults(); });
  const media = matchMedia('(max-width: 767px)');
  const filterLocation = () => {
    if (!media.matches && $('filter-dialog').open) $('filter-dialog').close();
    (media.matches ? $('dialog-filter-slot') : main.querySelector('.filter-slot')).append(filters);
  };
  media.addEventListener('change', filterLocation);
  filterLocation();
  renderResults();
}
function inRange(value, range) {
  if (!range) return true;
  const [min, max] = range.split('-').map(Number);
  return value >= min && value <= max;
}
function renderResults() {
  const form = $('filters');
  for (const key of ['region', 'category', 'duration', 'stops']) form.elements[key].value = state[key] === '1100000000' ? '' : state[key];
  const sorter = { popular: popularity, recent: latest };
  const results = matching().filter(item => inRange(item.duration, state.duration) && inRange(item.stops.length, state.stops)).sort(sorter[state.sort]);
  $('result-count').textContent = results.length + '개';
  $('course-results').innerHTML = results.length ? grid(results) : empty('조건에 맞는 코스가 없어요', '지역이나 필터를 바꾸어 다시 찾아보세요.', '<button type="button" class="button secondary" data-reset>필터 초기화</button>');
}
const won = value => new Intl.NumberFormat('ko-KR').format(value) + '원';
function hrefFor(link) {
  try { const url = new URL(link); if (['https:', 'http:'].includes(url.protocol)) return escape(url.href); } catch {}
  return '';
}
const travelNames = { walk:'도보', car:'자동차', transit:'대중교통' };
const difficultyNames = { easy:'가벼운 코스', moderate:'보통', challenging:'도전적인 코스' };
const distanceText = meters => meters >= 1000 ? (meters / 1000).toLocaleString('ko-KR', { maximumFractionDigits:1 }) + ' km' : Math.round(meters) + ' m';
function detail(item, target = main, isPreview = false, hydrate) {
  if (!isPreview) detailCleanup?.();
  const stops = item.stops.map((stop, index) => ({ ...stop, position:index+1 }));
  const gallery = [...new Set([item.image, ...(item.images || []), ...stops.flatMap(stop => stop.images?.length ? stop.images : [stop.image])].filter(Boolean))];
  const filePhoto = (url, alt, loading) => {
    const html = photo(url, alt, loading);
    return isPreview && url?.startsWith('/api/daylog/images/') ? html.replace(`src="${escape(url)}"`, `data-file="${escape(url.slice('/api/daylog/images/'.length))}" src="${asset('photo-fallback.svg')}"`) : html;
  };
  const stopImages = stop => [...new Set([stop.image, ...(stop.images || [])].filter(Boolean))];
  const travelModes = [...new Set(stops.slice(0,-1).map(stop => travelNames[stop.travelMode]).filter(Boolean))];
  const routeDistance = item.route?.distanceMeters ?? item.distanceMeters;
  const summary = [
    metric('flag', stops.length + '곳', '방문 장소'),
    item.estimatedMinutes ? metric('clock', minutes(item.estimatedMinutes), '제작자 추천 소요 시간') : '',
    item.duration ? metric('clock', minutes(item.duration), item.route ? '체류 및 예상 이동' : '체류 시간 합계') : '',
    routeDistance != null ? metric('pin', distanceText(routeDistance), '계획 경로 거리') : '',
    item.cost != null ? metric('bookmark', (item.estimatedCost ? '약 ' : '') + won(item.cost), '1인 예상 비용') : '',
    travelModes.length ? metric('compass', travelModes.join(' · '), '추천 이동수단') : '',
    difficultyNames[item.difficulty] ? metric('flag', difficultyNames[item.difficulty], '난이도') : '',
  ].join('');
  target.innerHTML = `<div class="${isPreview ? '' : 'frame story-course '}detail-page">${isPreview ? '' : `<nav class="breadcrumbs" aria-label="현재 위치"><a href="/discover">코스 찾기</a>${icon('chevron')}<span>${escape(region(item.region)?.name)}</span></nav>`}
  <section class="detail-top"><div class="detail-gallery"><div id="gallery-main">${filePhoto(gallery[0], item.title + ' 대표 이미지', 'eager')}</div>
  ${gallery.length > 1 ? `<div class="gallery-thumbs" aria-label="코스 갤러리">${gallery.map((url, index) => `<button type="button" data-gallery="${index}" aria-pressed="${!index}" aria-label="코스 사진 ${index + 1} 보기">${filePhoto(url)}</button>`).join('')}</div>` : ''}</div>
  <div class="detail-heading"><div class="tag-row">${sourceBadge(item)}${region(item.region) ? badge(region(item.region).name) : ''}${item.themes.map(id => badge(theme(id)?.name)).join('')}</div>
  <${isPreview ? 'h2' : 'h1'}>${escape(item.title)}</${isPreview ? 'h2' : 'h1'}><p>${escape(item.description)}</p>
  ${item.event ? `<p class="inline-note">${item.visitDates?.from > localDate() ? '오픈 예정 · ' : ''}${escape(item.event.title)} · ${escape(item.event.startDate)} ~ ${escape(item.event.endDate)}</p>` : ''}
  ${item.audience ? `<p>추천 대상 · ${escape(item.audience)}</p>` : ''}
  ${item.tags?.length ? `<div class="tag-row">${item.tags.map(tag => badge('#' + tag)).join('')}</div>` : ''}
  <div class="creator" data-course-creator><img src="${asset('default-boat.svg')}" alt="" width="44" height="44"><div><small>코스 제작자</small><strong>${escape(displayBrandName(item.author))}</strong></div></div>
  ${isPreview ? '' : `<div class="detail-reactions">${reactionButton('like', item)}${reactionButton('bookmark', item)}
  ${stat('heart', '좋아요 수', `<b data-like-count="${escape(item.slug)}">${item.likes}</b>`)}${stat('bookmark', '저장 수', `<b data-bookmark-count="${escape(item.slug)}">${item.bookmarks || 0}</b>`)}</div>
  <div class="detail-reactions share-actions"><button type="button" class="button secondary" data-copy>URL 복사</button><button type="button" class="button secondary" data-share ${navigator.share ? '' : 'hidden'}>공유</button></div>`}</div></section>
  <section class="course-summary" aria-label="코스 요약"><div class="route-metrics">${summary}</div></section>
  <section class="route-panel course-plot" aria-labelledby="course-map-title"><div class="section-heading"><div><h2 id="course-map-title">코스 지도</h2><p>목적지를 선택해 코스의 각 장면을 살펴보세요.</p></div>
  <button class="button primary" type="button" data-course-story>항해 스토리 재생</button></div>
  <div data-detail-map>${isPreview ? renderMap({ stops, route:item.route, tiles:catalog.tiles }) : ''}</div>
  ${isPreview ? '' : '<div class="course-map-stop" data-detail-selection aria-live="polite"></div>'}</section>
  <section class="course-timeline" aria-labelledby="itinerary-title"><div class="section-heading"><div><h2 id="itinerary-title">장소별 스토리</h2></div></div>
  ${item.source === 'mock' ? '<p class="sample-note">샘플 코스입니다. 사진은 생성 이미지이며 장소와 방문 시간은 예시입니다.</p>' : ''}
  ${item.official ? `<p class="sample-note official-note">${BRAND.name} 공식 추천 코스예요. 운영자가 공개 자료를 확인해 구성했으며 실제 방문 후기가 아닙니다. 정보 확인일 ${escape(item.contentCheckedOn || '미기재')} · 출처 ${escape(item.contentSources || '미기재')}. 표시되지 않은 운영 시간, 비용, 예약 여부는 미확인입니다.</p>` : ''}
  <ol class="place-list">${stops.map((stop, index) => {
    const locationLink = directionsLink(stop);
    const reference = hrefFor(stop.link);
    const images = stopImages(stop);
    const leg = item.route?.legs?.[index];
    const segment = index < stops.length-1 && [travelNames[stop.travelMode] || (leg && '도보'),
      leg && Number.isFinite(leg.distanceMeters) && distanceText(leg.distanceMeters),
      leg && Number.isFinite(leg.travelMinutes) && '예상 ' + minutes(leg.travelMinutes),
    ].filter(Boolean).join(' · ');
    return `<li class="course-scene" id="course-stop-${index+1}"><span class="stop-number" aria-hidden="true">${index + 1}</span><article class="place-card">
    <div class="place-media">${filePhoto(images[0],stop.name)}${images.length > 1 ? `<div class="place-slides" role="group" aria-label="${escape(stop.name)} 사진">${images.map((url,i) => `<button type="button" data-stop-slide="${index}:${i}" aria-pressed="${i===0}" aria-label="${i+1}번째 사진">${filePhoto(url)}</button>`).join('')}</div>` : ''}</div>
    <div class="place-copy"><div class="tag-row">${badge(stop.kind)}${stop.reservation ? badge('예약 필요') : ''}</div><h3><button type="button" data-course-stop="${index}">${escape(stop.name)}</button></h3>
    <p class="place-address">${icon('pin')} ${escape(stop.address || '주소 미등록')}${locationLink ? ` · <a href="${locationLink}" target="_blank" rel="noopener noreferrer">카카오맵 길찾기</a>` : ''}</p>
    ${stop.visitTime || stop.stayMinutes ? `<p class="place-time">${icon('clock')} ${[stop.visitTime && escape(stop.visitTime),stop.stayMinutes && minutes(stop.stayMinutes) + ' 체류'].filter(Boolean).join(' · ')}</p>` : ''}
    ${stop.note ? `<p>${escape(stop.note)}</p>` : ''}${stop.menu ? `<p><strong>추천 메뉴</strong> · ${escape(stop.menu)}</p>` : ''}${stop.tips ? `<p><strong>방문 팁</strong> · ${escape(stop.tips)}</p>` : ''}
    ${stop.cost != null ? `<p>예상 비용 · ${won(stop.cost)}</p>` : ''}${reference ? `<a class="text-link" href="${reference}" target="_blank" rel="noopener noreferrer">참고 링크</a>` : ''}</div></article>
    ${segment ? `<p class="course-leg">다음 목적지 · ${segment}${leg && stop.travelMode && stop.travelMode !== 'walk' ? ' (거리·시간은 도보 기준)' : ''}</p>` : ''}</li>`;
  }).join('')}</ol></section>
  ${isPreview ? '' : `<section id="course-departure" class="course-departure" aria-label="출항 준비"><div><h2>이 코스로 떠나볼까요?</h2><p>저장한 코스는 내 일정에서 다시 볼 수 있어요.</p></div><div class="editor-actions">
  <button class="button secondary" type="button" data-course-story>항해 스토리 보기</button>
  <button class="button secondary" type="button" data-schedule="${escape(item.slug)}">${icon('calendar')} 일정에 추가</button>${reactionButton('bookmark', item)}
  <button type="button" class="button secondary" data-copy>코스 공유</button>
  ${item.source === 'database' ? `<button class="button primary course-start" type="button" data-start-course="${item.id}"${item.visitDates && (localDate() < item.visitDates.from || localDate() > item.visitDates.to) ? ' disabled' : ''}><img src="${asset('sailboat.svg')}" alt=""> 내 배로 출항하기</button><button class="button secondary" type="button" data-report="course:${item.id}">코스 신고</button>` : ''}</div></section>
  ${item.source === 'database' ? '<section class="course-community" data-course-community hidden></section>' : ''}`}</div>`;

  const controller = isPreview ? null : new AbortController();
  let selected = 0;
  const map = isPreview ? null : mountMap(target.querySelector('[data-detail-map]'), {
    kakaoMapKey:catalog.kakaoMapKey, tiles:catalog.tiles, onSelect:index => selectStop(index),
  });
  function selectStop(index) {
    if (!stops[index]) return;
    selected = index;
    map?.update({ stops, route:item.route, selected });
    for (const control of target.querySelectorAll('[data-course-stop]')) {
      control.setAttribute('aria-pressed',String(Number(control.dataset.courseStop) === index));
    }
    const panel = target.querySelector('[data-detail-selection]');
    if (panel) {
      const stop = stops[index];
      panel.innerHTML = `${stopImages(stop).length ? filePhoto(stopImages(stop)[0],stop.name) : ''}<div><strong>${escape(stop.name)}</strong>
      ${stop.note ? `<p>${escape(stop.note)}</p>` : ''}<a href="#course-stop-${index+1}">이 장소의 이야기 보기</a></div>`;
    }
  }
  selectStop(0);
  hydrate?.(target);
  const surface = target.querySelector('.detail-page');
  surface.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if ('gallery' in button.dataset) {
      const index = Number(button.dataset.gallery);
      target.querySelector('#gallery-main').innerHTML = filePhoto(gallery[index], item.title + ' 코스 사진 ' + (index + 1), 'eager');
      for (const thumb of button.parentElement.children) thumb.setAttribute('aria-pressed', String(thumb === button));
    }
    if ('stopSlide' in button.dataset) {
      const [stop,index] = button.dataset.stopSlide.split(':').map(Number);
      const media = button.closest('.place-media');
      media.firstElementChild.outerHTML = filePhoto(stopImages(stops[stop])[index],stops[stop].name);
      for (const thumb of button.parentElement.children) thumb.setAttribute('aria-pressed',String(thumb === button));
    }
    if ('courseStop' in button.dataset) selectStop(Number(button.dataset.courseStop));
    if ('courseStory' in button.dataset) {
      const readDraftImage = async (item, _stop, { signal } = {}) => {
        const url = typeof item === 'string' ? item : item.url;
        if (!url?.startsWith('/api/daylog/images/')) return url;
        const response = await fetch(url,{ headers:{ Authorization:'Bearer '+window.daylogAuth.token() },signal });
        if (!response.ok) return null;
        const blob = await response.blob();
        if (signal?.aborted) return null;
        const objectUrl = URL.createObjectURL(blob);
        return { url:objectUrl, cleanup:() => URL.revokeObjectURL(objectUrl) };
      };
      void playStory(button,{
        source:'course', title:item.title, stops, cover:item.image, region:region(item.region)?.name,
        route:item.route, tiles:catalog.tiles,
        mediaUrl:isPreview ? readDraftImage : undefined,
        onAction:!isPreview && item.source === 'database' ? () => startVoyage(item.id) : undefined,
        onSave:!isPreview && item.source === 'database' ? () => {
          if (!reactions.bookmark.includes(item.slug)) surface.querySelector('[data-reaction=bookmark]')?.click();
          else toast('이미 저장한 코스예요.');
        } : undefined,
        onShare:!isPreview ? () => share(Boolean(navigator.share)) : undefined,
      });
    }
    if ('gallery' in button.dataset || 'stopSlide' in button.dataset) hydrate?.(target);
  }, controller ? { signal:controller.signal } : undefined);
  if (!isPreview) {
    detailCleanup = () => { controller.abort(); map.dispose(); };
    void mountCourseReviews(surface,item,controller.signal);
  }
}

async function mountCourseReviews(surface,item,signal) {
  const section = surface.querySelector('[data-course-community]');
  if (!section) return;
  const endpoint = '/community/courses/' + encodeURIComponent(item.slug) + '/story';
  const show = data => {
    const creator = surface.querySelector('[data-course-creator] img');
    if (data.author?.id && data.author.avatar) creator.src = `/api/daylog/community/avatars/${encodeURIComponent(data.author.id)}/${encodeURIComponent(data.author.avatar)}.webp`;
    section.innerHTML = `<div class="section-heading"><div><h2>이 코스의 항해 후기</h2>
      <p>${data.ratings.count ? `평점 ${Number(data.ratings.average).toFixed(1)} / 5 · ${data.ratings.count}명` : '아직 등록된 평점이 없어요.'}</p></div></div>
      ${data.canRate || data.ownScore ? `<form data-course-rating class="course-rating"><label>내 평점 <select name="score" required><option value="">선택</option>${[5,4,3,2,1].map(score => `<option value="${score}" ${data.ownScore===score ? 'selected' : ''}>${score}점</option>`).join('')}</select></label>
      ${data.canRate ? '<button class="button primary" type="submit">평점 저장</button>' : ''}
      ${data.ownScore ? '<button class="button secondary" type="button" data-rating-remove>평점 삭제</button>' : ''}</form>` : ''}
      ${data.journals.length ? `<ul class="course-reviews">${data.journals.map(journal => `<li><a href="/journals/${encodeURIComponent(journal.id)}">
      ${journal.cover ? photo(voyagePhotoUrl(journal.id,journal.cover,true),journal.title) : ''}
      <div><h3>${escape(journal.title)}</h3><p>${escape(displayBrandName(journal.author?.nickname))}</p>
      ${journal.introduction ? `<p>${escape(journal.introduction)}</p>` : ''}</div></a></li>`).join('')}</ul>` : '<p>아직 공유된 항해일지가 없어요.</p>'}
      ${data.related.length ? `<h3>제작자의 다른 코스</h3><ul class="course-related">${data.related.map(related => `<li><a class="text-link" href="${courseHref(related)}">${escape(related.title)}</a></li>`).join('')}</ul>` : ''}`;
    section.hidden = false;
  };
  let saving = false;
  const rate = async score => {
    if (saving) return;
    saving = true;
    try { show(await request(endpoint + '/rating',{ method:'PUT',body:{score},signal })); toast(score === null ? '평점을 삭제했어요.' : '평점을 저장했어요.'); }
    catch (error) { if (!signal.aborted) toast(error.message); }
    finally { saving = false; }
  };
  const load = async () => {
    try {
      const data = await request(endpoint,{signal});
      if (!signal.aborted) show(data);
    } catch {
      if (signal.aborted) return;
      section.hidden = false;
      section.innerHTML = `<div class="section-heading"><div><h2>이 코스의 항해 후기</h2>
        <p role="status">항해 후기와 평점을 불러오지 못했어요.</p></div></div>
        <button type="button" class="button secondary" data-review-retry>다시 불러오기</button>`;
    }
  };
  section.addEventListener('submit', event => {
    if (!event.target.matches('[data-course-rating]')) return;
    event.preventDefault();
    void rate(Number(new FormData(event.target).get('score')));
  },{signal});
  section.addEventListener('click', event => {
    if (event.target.closest('[data-rating-remove]')) void rate(null);
    const retry = event.target.closest('[data-review-retry]');
    if (retry && !retry.disabled) {
      retry.disabled = true;
      void load();
    }
  },{signal});
  await load();
}
const logTabs = { boat: '나의 배', voyages: '진행 중인 코스', schedule: '예정된 코스', completed: '다녀온 코스',
  journals: '나의 항해일지', created: '제작 코스', saved: '저장한 코스', savedJournals: '저장한 항해일지', drafts: '작성 중인 초안' };
const logGroups = [['활동', ['voyages', 'schedule', 'completed']], ['기록', ['journals', 'created', 'saved', 'savedJournals', 'drafts']], ['꾸미기', ['boat']]];
let member, memberError, savedJournals;
const voyageTabs = ['boat','voyages','completed','journals'];
const statusLabels = { draft: '임시 저장', published: '공개', private: '비공개', archived: '보관' };
function memberCard() {
  const profile = member || {};
  const stats = profile.stats || {};
  const boat = profile.boat || voyageAccount?.boat;
  const name = displayBrandName(profile.nickname);
  const count = (value, fallback) => value ?? fallback ?? '–';
  const items = [['완주', count(stats.fullVoyages, voyageAccount?.full)], ['제작 코스', count(stats.courses, myLog?.courses.filter(item => item.status !== 'archived').length)],
    ['팔로워', count(stats.followers)], ['팔로잉', count(stats.following)]];
  return `<section class="member-card" aria-label="내 프로필"><div class="member-head"><span class="member-avatar" data-member-avatar aria-hidden="true">${escape(name.slice(0, 1))}</span>
    <div><h1>${escape(name)}</h1><p>${escape(profile.introduction || '소개 글을 작성해 나를 알려보세요.')}</p></div></div>
    ${boat ? `<div class="member-boat">${boatImage(boat.design, boat.equipment)}<span>${escape(boat.name)}</span></div>` : ''}
    <dl class="member-stats">${items.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    <div class="member-actions"><a class="button secondary" href="/profile-settings">프로필 편집</a><a class="button secondary" href="/settings">계정 설정</a></div></section>`;
}
function saved() {
  if (!state.userId) return accountGate('마이로그', '로그인하면 내가 만든 코스와 저장한 코스, 예정된 항해를 볼 수 있어요.');
  if (!(logTab in logTabs) || !Object.hasOwn(logTabs, logTab)) logTab = 'created';
  const items = catalog.courses.filter(item => isMarked('bookmark', item.slug));
  const own = myLog?.courses.filter(item => logTab === 'drafts' ? item.status === 'draft' || (item.status !== 'archived' && item.liveRevision != null && item.draftRevision > item.liveRevision) : item.status !== 'draft');
  const retry = text => `<div class="state-panel error-state"><p>${text}</p><button class="button secondary" type="button" data-retry-log>다시 시도</button></div>`;
  let content = `<div class="skeleton-list" aria-hidden="true">${'<div class="skeleton"></div>'.repeat(3)}</div><p class="sr-only" role="status">마이로그를 불러오는 중입니다.</p>`;
  if (logTab === 'saved') {
    content = reactionsError ? retry('저장한 코스를 불러오지 못했습니다.')
      : items.length ? grid(items) : empty('저장한 코스가 없어요', '다시 보고 싶은 코스를 저장해 보세요.', '<a class="button primary" href="/discover">코스 찾기</a>');
  } else if (logTab === 'savedJournals') {
    if (savedJournals === undefined) void loadSavedJournals();
    else if (savedJournals === null) content = retry('저장한 항해일지를 불러오지 못했습니다.');
    else content = savedJournals.length ? `<ul class="log-list">${savedJournals.map(item => `<li><div>${badge(region(item.region)?.name || '서울')}<h2><a href="/journals/${item.id}">${escape(item.title)}</a></h2>
      <p>${escape(displayBrandName(item.author?.nickname))} · ${item.visited}곳 방문</p></div><a class="button secondary" href="/journals/${item.id}">항해일지 보기</a></li>`).join('')}</ul>`
      : empty('저장한 항해일지가 없어요', '커뮤니티에서 마음에 드는 항해일지를 저장해 보세요.', '<a class="button primary" href="/community">항해일지 둘러보기</a>');
  } else if (voyageTabs.includes(logTab)) {
    if (voyageAccountError) content = retry('항해 기록을 불러오지 못했습니다.');
    else if (voyageAccount) {
      const list = voyageAccount.voyages;
      if (logTab === 'boat') content = boatPanel(voyageAccount);
      if (logTab === 'voyages') content = voyageList(list.filter(item => ['in_progress','paused'].includes(item.status)));
      if (logTab === 'completed') content = voyageList(list.filter(item => ['completed','abandoned'].includes(item.status)));
      if (logTab === 'journals') content = voyageList(list.filter(item => item.status === 'completed'), true);
    }
  } else if (logError) content = retry('마이로그를 불러오지 못했습니다.');
  else if (myLog && logTab === 'schedule') {
    const upcoming = myLog.schedule.filter(item => item.date >= localDate());
    content = upcoming.length ? `<ul class="log-list">${upcoming.map(item => `<li><div><a class="text-link" href="/courses/${encodeURIComponent(item.slug)}?schedule=${encodeURIComponent(item.date)}">${escape(item.title)}</a>
      <p><time>${escape(item.date)}</time> · ${minutes(item.duration)}</p></div><a class="button secondary" href="/calendar?date=${encodeURIComponent(item.date)}">달력에서 보기</a></li>`).join('')}</ul>`
      : empty('예정된 코스가 없어요', '코스 상세에서 방문 날짜를 선택해 일정을 추가할 수 있어요.', '<a class="button primary" href="/discover">코스 둘러보기</a>');
  } else if (own) {
    content = own.length ? `<ul class="log-list">${own.map(item => `<li><div>${badge(statusLabels[item.status])}
      <h2>${item.status === 'published' ? `<a href="${courseHref(item)}">${escape(item.title)}</a>` : escape(item.title)}</h2></div>
      <div class="editor-actions">${item.status === 'archived' ? '' : `<a class="button secondary" href="/create-course?id=${item.id}">${logTab === 'drafts' ? '이어서 편집' : '수정'}</a>
      <button class="button secondary" type="button" data-start-course="${item.id}">출발하기</button>
      ${item.status === 'published' ? `<button class="button secondary" type="button" data-log-status="private" data-id="${item.id}">비공개로 전환</button>` : ''}
      ${item.status === 'private' ? `<button class="button secondary" type="button" data-log-status="published" data-id="${item.id}">다시 공개</button>` : ''}
      <button class="button quiet" type="button" data-log-status="archived" data-id="${item.id}">보관</button>`}</div></li>`).join('')}</ul>`
      : empty(logTab === 'drafts' ? '작성 중인 초안이 없어요' : '만든 코스가 없어요', '하루의 방문 장소를 골라 새 코스를 만들어 보세요.', '<a class="button primary" href="/create-course?new=1">새 코스 만들기</a>');
  }
  const active = activeVoyage();
  const quick = [['/shipyard', '나의 배', 'anchor'], ['/collection', '탐험 도감', 'compass'], ['/collection?tab=achievements', '업적', 'flag'], ['/plans', '내 일정', 'calendar']];
  const focusTab = main.querySelector('[data-log-tab]:focus')?.dataset.logTab;
  // Late data (member, voyages) re-renders this page; keep what the member was typing in the boat form.
  const typing = [...main.querySelectorAll('#boat-form [name]')].map(field => [field.name, field.value]);
  main.innerHTML = `<section class="frame my-log-layout my-log">
    <aside class="my-log-side">${memberCard()}
      <nav class="quick-links" aria-label="빠른 이동">${quick.map(([href, label, symbol]) => `<a href="${href}">${icon(symbol)}<span>${label}</span></a>`).join('')}</nav>
      <nav class="log-side-tabs" aria-label="마이로그 메뉴">${logGroups.map(([group, ids]) => `<div class="log-group"><p>${group}</p>${ids.map(id =>
        `<button type="button" data-log-tab="${id}" ${logTab === id ? 'aria-current="page"' : ''}>${logTabs[id]}</button>`).join('')}</div>`).join('')}</nav>
    </aside>
    <div class="my-log-main">
      ${active && logTab !== 'voyages' ? `<div class="home-voyage"><img src="${asset('personal-boat.svg')}" alt=""><div><p class="eyebrow">${active.status === 'paused' ? '잠시 멈춘 코스' : '진행 중인 코스'}</p><strong>${escape(active.title)}</strong><p>${active.visited}/${active.total}곳 방문</p></div><a class="button primary" href="/voyages/${active.id}">이어서 진행하기</a></div>` : ''}
      <header class="log-content-head"><h2>${logTabs[logTab]}</h2>${['created', 'drafts'].includes(logTab) ? '<a class="button primary" href="/create-course?new=1">새 코스 만들기</a>' : ''}</header>
      ${content}</div></section>`;
  if (focusTab) main.querySelector(`[data-log-tab="${focusTab}"]`)?.focus();
  for (const [name, value] of typing) {
    const field = main.querySelector(`#boat-form [name="${name}"]`);
    if (field) field.value = value;
  }
  // On mobile the tabs scroll sideways; keep the current one visible without moving the page.
  const tabs = main.querySelector('.log-side-tabs'), current = tabs?.querySelector('[aria-current]');
  if (tabs && current && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = current.offsetLeft - (tabs.clientWidth - current.offsetWidth) / 2;
  void paintMemberAvatar(main.querySelector('[data-member-avatar]'));
}
async function loadSavedJournals() {
  const epoch = authEpoch;
  savedJournals = undefined;
  try {
    const result = await request('/community/feed?mode=saved');
    if (epoch !== authEpoch) return;
    savedJournals = result.items;
  } catch { if (epoch === authEpoch) savedJournals = null; }
  if (page === 'saved' && logTab === 'savedJournals') saved();
}
// Profile photos are private files served after a permission check, so they are fetched with the token.
const avatarCache = new Map();
async function paintMemberAvatar(target) {
  if (!target || !member?.avatar || !member.profileId) return;
  const key = member.profileId + '/' + member.avatar;
  try {
    if (!avatarCache.has(key)) avatarCache.set(key, fetch('/api/daylog/community/avatars/' + key + '.webp', { headers: { Authorization: 'Bearer ' + window.daylogAuth.token() } })
      .then(response => response.ok ? response.blob() : null).then(blob => blob && URL.createObjectURL(blob)));
    const url = await avatarCache.get(key);
    if (url && target.isConnected) target.innerHTML = `<img src="${url}" alt="">`;
  } catch { /* The initial stays visible. */ }
}
function accountGate(title, description) {
  main.innerHTML = `<section class="frame simple-page"><h1>${title}</h1>${authReady()
    ? empty('로그인이 필요해요', description, `<div class="editor-actions center"><a class="button primary" data-login href="${loginHref()}">로그인</a><a class="button secondary" href="/signup">회원가입</a></div>`)
    : '<p role="status">계정을 확인하는 중입니다.</p>'}</section>`;
}
async function create() {
  editorCleanup?.();
  editorCleanup = undefined;
  if (!state.userId) return accountGate('코스 만들기', '로그인하면 초안을 저장하고 완성한 코스를 공유할 수 있어요.');
  const epoch = authEpoch;
  const isCurrent = () => epoch === authEpoch;
  // The editor is only needed on /create-course, so it loads on demand.
  const { mountEditor } = await import('./editor.js');
  if (!isCurrent()) return;
  const disposal = await mountEditor({ root: main, userId: state.userId, options: catalog, escape, minutes,
    preview: (target, item, hydrate) => detail(item, target, true, hydrate), toast, isCurrent });
  if (isCurrent()) editorCleanup = disposal;
  else disposal?.();
}
async function openVoyage() {
  voyageCleanup?.();
  voyageCleanup = undefined;
  if (!state.userId) return accountGate('진행 중인 코스', '로그인하면 코스를 이어서 진행할 수 있어요.');
  const epoch = authEpoch;
  const isCurrent = () => epoch === authEpoch;
  main.innerHTML = '<section class="frame initial"><p role="status">항해를 불러오는 중입니다.</p></section>';
  const dispose = await mountVoyage({ root:main, id:main.dataset.slug, userId:state.userId, options:catalog, isCurrent, toast });
  if (isCurrent()) voyageCleanup = dispose;
  else dispose();
}
async function startVoyage(courseId, abandonId) {
  if (!state.userId) return showLogin();
  if (startingVoyage) return;
  const epoch = authEpoch;
  const access = window.daylogAuth.token();
  const call = (path, options = {}) => request(path, { ...options, access });
  const key = 'daylog:voyage-start:' + state.userId + ':' + courseId;
  let id = crypto.randomUUID();
  try { id = sessionStorage.getItem(key) || id; sessionStorage.setItem(key, id); } catch {}
  startingVoyage = true;
  try {
    if (abandonId) {
      const prior = await call('/voyages/' + abandonId);
      if (epoch !== authEpoch) return;
      if (['in_progress','paused'].includes(prior.status)) await call('/voyages/' + abandonId + '/status', {
        method:'PUT', body:{ status:'abandoned', revision:prior.revision, write:crypto.randomUUID() },
      });
    }
    if (epoch !== authEpoch) return;
    const result = await call('/voyages', { method:'POST', body:{ id, courseId, date:params.get('schedule') || null } });
    if (epoch !== authEpoch) return;
    if (result.existing) {
      voyageIntent = { courseId, active:result.id };
      $('existing-voyage-link').href = '/voyages/' + result.id;
      if (!$('existing-voyage').open) $('existing-voyage').showModal();
      return;
    }
    try { sessionStorage.removeItem(key); } catch {}
    const slug = catalog.courses.find(item => item.id === courseId)?.slug;
    if (slug) track('trip_start', { courseId:slug, flow:'voyage' });
    location.assign('/voyages/' + result.id);
  } catch (error) { if (epoch === authEpoch) toast(error.message); }
  finally { startingVoyage = false; }
}
document.addEventListener('submit', async event => {
  if (event.target.id !== 'boat-form') return;
  event.preventDefault();
  const epoch = authEpoch;
  const fields = Object.fromEntries(new FormData(event.target));
  const button = event.target.querySelector('button');
  button.disabled = true;
  try {
    const result = await request('/voyages/boat', { method:'PUT', body:fields });
    if (epoch !== authEpoch) return;
    voyageAccount = result;
    saved();
    toast('나의 배를 저장했습니다.');
  } catch (error) { if (epoch === authEpoch) toast(error.message); }
  finally { button.disabled = false; }
});
function communityContext() {
  const epoch=authEpoch;
  return {options:catalog,userId:state.userId,toast,login:showLogin,isCurrent:()=>epoch===authEpoch};
}
function openCommunity() {
  communityCleanup?.();
  communityCleanup=undefined;
  if (protectedCommunity.includes(page)&&!state.userId) return accountGate(BRAND.name,'로그인하면 나의 탐험 기록과 설정을 관리할 수 있어요.');
  communityCleanup=mountCommunity(main,communityContext());
}
function openReport(target) {
  if (!state.userId) return showLogin();
  const [kind,id]=target.split(':');
  reportTarget={kind,target:id};
  $('content-report').reset();
  $('report-result').textContent='';
  $('report-dialog').showModal();
}
$('content-report').addEventListener('submit',async event=>{
  event.preventDefault();
  if (!reportTarget) return;
  const button=event.submitter;
  button.disabled=true;
  const epoch=authEpoch;
  try {
    await request('/community/reports',{method:'POST',body:{...reportTarget,...Object.fromEntries(new FormData(event.target))}});
    if (epoch===authEpoch) { $('report-dialog').close(); toast('신고가 접수됐습니다.'); }
  } catch(error) { if (epoch===authEpoch) $('report-result').textContent=error.message; }
  finally { button.disabled=false; }
});
function notFound() {
  main.innerHTML = `<section class="frame simple-page"><h1>코스를 찾을 수 없어요</h1><p class="subhead">코스 주소를 확인하거나 코스 찾기에서 다른 코스를 찾아보세요.</p><a class="button primary" href="/discover">코스 찾기</a></section>`;
}
function refresh() {
  updateQuery();
  if (page === 'home') renderHomeSections();
  if (page === 'discover') renderResults();
}
function toast(message) {
  clearTimeout(toastTimer);
  $('day-toast').textContent = message;
  toastTimer = setTimeout(() => { $('day-toast').textContent = ''; }, 3600);
}
function updateReactions() {
  for (const button of main.querySelectorAll('[data-reaction]')) {
    const { reaction, course: slug } = button.dataset;
    const item = course(slug);
    if (!item) continue;
    const pressed = isMarked(reaction, slug);
    const label = buttonLabels[reaction][Number(pressed)];
    button.disabled = pendingReactions.has(slug);
    button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-label', item.title + ' ' + label);
    if (!button.classList.contains('card-bookmark')) button.querySelector('span').textContent = label;
  }
  for (const count of main.querySelectorAll('[data-like-count], [data-bookmark-count]')) {
    const item = course(count.dataset.likeCount || count.dataset.bookmarkCount);
    if (item) count.textContent = (count.dataset.likeCount ? item.likes : item.bookmarks) || 0;
  }
}
async function toggleReaction(button) {
  const { reaction, course: slug } = button.dataset;
  if (!state.userId) return showLogin();
  const item = course(slug);
  if (!item || pendingReactions.has(slug)) return;
  if (item.source === 'mock') return toast('샘플 코스는 좋아요나 저장을 할 수 없습니다.');
  if (reactionsError) return toast('좋아요와 저장 상태를 확인할 수 없습니다. 새로고침 후 다시 시도해주세요.');
  pendingReactions.add(slug);
  updateReactions();
  const epoch = authEpoch;
  const active = !isMarked(reaction, slug);
  try {
    const result = await request('/courses/' + encodeURIComponent(slug) + '/reaction', { method: 'PUT', body: { type: reaction, active } });
    if (epoch !== authEpoch) return;
    reactions[reaction] = result.active ? [...reactions[reaction], slug] : reactions[reaction].filter(value => value !== slug);
    item.likes = result.likes;
    item.bookmarks = result.bookmarks;
    if (reaction === 'bookmark' && result.active) track('course_save_undated', { courseId:slug });
    if (page === 'saved') {
      saved();
      (main.querySelector('.card-link') || main.querySelector('.empty a'))?.focus();
    }
    toast(reaction === 'bookmark' ? (active ? '코스를 저장했습니다.' : '코스 저장을 취소했습니다.') : (active ? '좋아요를 눌렀습니다.' : '좋아요를 취소했습니다.'));
  } catch (error) { if (epoch === authEpoch) toast(error.message); }
  finally { pendingReactions.delete(slug); updateReactions(); }
}
function openSchedule(item) {
  if (!state.userId) return showLogin();
  if (item?.source !== 'database') return toast('샘플 코스는 일정에 추가할 수 없습니다.');
  scheduleCourse = item;
  $('schedule-course').textContent = item.title;
  $('schedule-message').textContent = '';
  $('schedule-link').hidden = true;
  const date = $('course-schedule').elements.date;
  date.min = item.visitDates?.from || '';
  date.max = item.visitDates?.to || '';
  date.value = date.min > localDate() ? date.min : localDate();
  $('schedule').showModal();
}
$('course-schedule').addEventListener('submit', async event => {
  event.preventDefault();
  const date = new FormData(event.currentTarget).get('date');
  if (!scheduleCourse || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date || '')) {
    $('schedule-message').textContent = '방문 날짜를 확인해주세요.';
    return;
  }
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const { added } = await request('/courses/' + encodeURIComponent(scheduleCourse.slug) + '/schedule', { method: 'PUT', body: { date } });
    if (added) track('course_save_dated', { courseId:scheduleCourse.slug, date });
    $('schedule-message').textContent = added ? '내 일정에 추가했습니다.' : '이미 이 날짜에 추가한 코스입니다.';
    $('schedule-link').href = '/calendar?date=' + date;
    $('schedule-link').hidden = false;
  } catch (error) { $('schedule-message').textContent = error.message; }
  finally { button.disabled = false; }
});
async function share(native) {
  const selected = catalog.courses[0];
  if (!selected) return;
  const id = Math.random().toString(36).slice(2, 10);
  const link = new URL(courseHref(selected), location.origin);
  link.searchParams.set('ref', 'share');
  link.searchParams.set('sid', id);
  const url = link.href;
  try {
    if (native && navigator.share) await navigator.share({ title: brandTitle(selected.title), text: selected.description, url });
    else {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(url);
      toast('코스 URL을 복사했습니다.');
    }
    track('course_share_copy', { courseId:selected.slug, shareId:id });
  } catch (error) {
    if (error.name !== 'AbortError') window.prompt('코스 URL', url);
  }
}
async function changeStatus(button) {
  const item = myLog?.courses.find(item => item.id === button.dataset.id);
  if (!item) return;
  const status = button.dataset.logStatus;
  if (status === 'archived' && !window.confirm('코스를 보관하면 다른 사람이 볼 수 없고 다시 공개할 수 없습니다. 보관할까요?')) return;
  button.disabled = true;
  const epoch = authEpoch;
  try {
    await request('/mine/' + item.id + '/status', { method: 'PUT', body: { revision: item.revision, status } });
    if (epoch === authEpoch) {
      try { catalog.courses = (await request('/courses')).courses; } catch {}
      await loadAccount();
      toast('코스가 ' + statusLabels[status] + ' 상태로 변경되었습니다.');
    }
  } catch (error) { if (epoch === authEpoch) toast(error.message); }
  finally { button.disabled = false; }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.open) $(data.open)?.showModal();
  if ('dismiss' in data || data.close === 'authModal') button.closest('dialog')?.close();
  if (data.reaction) void toggleReaction(button);
  if ('login' in data && button.tagName === 'BUTTON') showLogin();
  if ('copy' in data || 'share' in data) void share('share' in data);
  if (data.logTab) {
    logTab = data.logTab;
    history.replaceState(null, '', '/my-log?tab=' + logTab);
    saved();
    main.querySelector('[aria-current="page"]')?.focus();
  }
  if (data.logStatus) void changeStatus(button);
  if (data.startCourse) void startVoyage(data.startCourse);
  if (data.report) openReport(data.report);
  if (button.closest('#home-journals')) feedAction(event,communityContext());
  if ('replaceVoyage' in data && voyageIntent) {
    $('existing-voyage').close();
    void startVoyage(voyageIntent.courseId, voyageIntent.active);
  }
  if ('retryLog' in data) void Promise.all([load(), loadAccount()]);
  if (data.schedule) openSchedule(course(data.schedule));
  if ('category' in data) { state.category = data.category; refresh(); }
  if ('reset' in data) {
    const focusWasInResults = Boolean(button.closest('.empty'));
    Object.assign(state, { region: '', category: '', duration: '', stops: '', keyword: '' });
    if ($('course-keyword')) $('course-keyword').value = '';
    syncSearch(); refresh();
    if (focusWasInResults) (page === 'home' ? $('home-categories').querySelector('button') : $('course-sort'))?.focus();
  }
  if ('retryEvents' in data) loadRecommendations();
  if ('retryCatalog' in data) load();
  if ('spotCategory' in data) { state.spotCategory = data.spotCategory; loadRecommendations(); }
  if (data.introClose) { storageSet(data.introClose === 'boat' ? introKey + ':boat' : introKey, '1'); renderIntro(); }
  if (data.spotAdd) {
    const spot = spotItems.find(item => item.id === data.spotAdd);
    if (!spot) return;
    try { sessionStorage.setItem('daylog:pending-stop', JSON.stringify({ name: spot.name, kind: spotNames[spot.category], address: spot.address, latitude: spot.latitude, longitude: spot.longitude })); }
    catch { return toast('브라우저 저장소를 사용할 수 없어 장소를 옮기지 못했어요.'); }
    location.assign('/create-course?new=1');
  }
  if (data.spotSave) {
    if (!state.userId) return showLogin();
    const spot = spotItems.find(item => item.id === data.spotSave);
    if (!spot) return;
    button.disabled = true;
    request('/spots/' + spot.id + '/save', { method: 'PUT', body: { active: !spot.saved } })
      .then(() => { spot.saved = !spot.saved; button.textContent = spot.saved ? '저장됨' : '저장'; button.setAttribute('aria-pressed', String(spot.saved)); toast(spot.saved ? '장소를 저장했어요.' : '저장을 취소했어요.'); })
      .catch(error => toast(error.message)).finally(() => { button.disabled = false; });
  }
});
document.addEventListener('error', event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fallback) return;
  img.dataset.fallback = 'true';
  img.src = asset('photo-fallback.svg');
}, true);
async function loadAccount() {
  if (!state.userId) return;
  const epoch = authEpoch;
  const wantsVoyages = page === 'saved' || page === 'home';
  const accountRequest = wantsVoyages ? request('/voyages/account').then(value => {
    if (epoch !== authEpoch) return;
    voyageAccount = value;
    voyageAccountError = false;
    if (page === 'home') { renderHomeVoyage(); renderIntro(); }
    if (catalog && page === 'saved') saved();
  }, () => {
    if (epoch !== authEpoch) return;
    voyageAccountError = true;
    if (catalog && page === 'saved') saved();
  }) : null;
  const requests = [request('/reactions')];
  if (page === 'saved') {
    requests.push(request('/mine'), request('/schedule'));
    // Phase 6 member state; older databases without it fall back to counts derived on the page.
    request('/member').then(value => { if (epoch === authEpoch) { member = value; memberError = false; if (catalog) saved(); } },
      () => { if (epoch === authEpoch) memberError = true; });
  }
  const [marked, owned, schedule] = await Promise.allSettled(requests);
  if (epoch !== authEpoch) return;
  reactionsError = marked.status !== 'fulfilled';
  if (!reactionsError) reactions = marked.value;
  if (page === 'saved') {
    logError = owned.status !== 'fulfilled' || schedule.status !== 'fulfilled';
    if (!logError) myLog = { courses: owned.value, schedule: schedule.value };
    if (catalog) saved();
  } else if (catalog) updateReactions();
  await accountRequest;
}
window.addEventListener('duck-auth-changed', event => {
  if (state.userId === event.detail.userId) {
    if (catalog && !state.userId && page === 'create') accountGate('코스 만들기', '로그인하면 초안을 저장하고 코스를 공유할 수 있어요.');
    if (catalog && !state.userId && page === 'saved') saved();
    if (catalog && !state.userId && page === 'voyage' && main.getAttribute('aria-busy') !== 'true') void openVoyage();
    return;
  }
  closeStory();
  main.querySelector('[data-course-rating]')?.remove();
  authEpoch++;
  state.userId = event.detail.userId;
  reactions = { like: [], bookmark: [] };
  reactionsError = Boolean(state.userId);
  myLog = undefined;
  member = undefined;
  savedJournals = undefined;
  logError = false;
  voyageAccount = undefined;
  voyageAccountError = false;
  voyageIntent = undefined;
  reportTarget=undefined;
  if ($('report-dialog').open) $('report-dialog').close();
  if (communityPages.includes(page)&&catalog&&main.getAttribute('aria-busy')!=='true') openCommunity();
  if (['home','discover','detail','journal'].includes(page) && catalog && main.getAttribute('aria-busy')!=='true')
    void load({keepContent:page==='detail'&&!state.userId});
  if ($('existing-voyage').open) $('existing-voyage').close();
  if (page === 'home') { renderHomeVoyage(); renderIntro(); }
  if (catalog && page === 'voyage' && main.getAttribute('aria-busy') !== 'true') void openVoyage();
  if ($('schedule').open) $('schedule').close();
  if (catalog && page === 'create' && main.getAttribute('aria-busy') !== 'true') void create();
  if (catalog && page === 'saved') saved();
  else if (catalog) updateReactions();
  if (state.userId) void loadAccount();
});
window.addEventListener('pageshow', event => {
  if (event.persisted && state.userId) void loadAccount();
});
async function load({ keepContent = false } = {}) {
  main.setAttribute('aria-busy', 'true');
  if (!keepContent) { detailCleanup?.(); detailCleanup = undefined; }
  if (!keepContent) main.innerHTML = `<div class="frame initial"><p role="status">코스를 불러오는 중입니다.</p>${skeleton()}</div>`;
  try {
    await awaitsAuth();
    if (communityPages.includes(page)||['create','detail','saved','voyage','journal'].includes(page)) {
      const options = await request('/options');
      catalog = { ...options, courses: [] };
      if (page === 'detail') catalog.courses = [await request('/courses/' + encodeURIComponent(main.dataset.slug))];
      if (page === 'saved') {
        try { catalog.courses = (await request('/courses')).courses; }
        catch { if (logTab === 'saved') throw new Error('Public courses unavailable'); }
      }
    } else {
      try { catalog = await request('/courses'); }
      catch { catalog = { ...await request('/options'), courses: [], unavailable: true }; }
    }
    if (!region(state.region)) state.region = '';
    if (!theme(state.category)) state.category = '';
    if (page === 'home') home();
    if (page === 'discover') discover();
    if (page === 'saved') saved();
    if (page === 'create') await create();
    if (page === 'detail') {
      const [item] = catalog.courses;
      detail(item);
      if (!openedCourse && item.source === 'database') {
        openedCourse = true;
        const source = viewSource(params);
        // Card previews already count the view. Record direct and shared detail visits here.
        if (params.get('from') !== 'home-preview') track('course_view', { courseId:item.slug, source });
        if (source === 'share') track('shared_link_open', { courseId:item.slug, shareId:params.get('sid'), loggedIn:Boolean(state.userId) });
        if (location.hash === '#course-departure') $('course-departure')?.scrollIntoView();
        if (params.get('action') === 'save' && state.userId) openSchedule(item);
      }
    }
    if (page === 'voyage') {
      // Enable subsequent Auth changes while the owner request is pending.
      main.removeAttribute('aria-busy');
      await openVoyage();
    }
    if (communityPages.includes(page)) openCommunity();
    if (page === 'journal') {
      communityCleanup?.();
      const journal = await request('/journals/' + encodeURIComponent(main.dataset.slug));
      mountPublicJournal(main,journal,region(journal.region)?.name,toast);
      communityCleanup=connectJournalSocial(main.querySelector('.voyage-page'),journal,communityContext());
    }
    if (catalog.unavailable) {
      const results = page === 'home' ? $('home-sections') : $('course-results');
      results.innerHTML = empty('코스 목록에 연결하지 못했어요', '잠시 후 다시 시도해주세요.', '<button class="button secondary" type="button" data-retry-catalog>다시 시도</button>');
    }
    updateReactions();
  } catch (error) {
    if (['detail','journal'].includes(page) && error.status === 404) notFound();
    else main.innerHTML = `<div class="frame simple-page">${empty('코스를 불러오지 못했어요', '잠시 후 다시 시도해주세요.', '<button class="button primary" type="button" data-retry-catalog>다시 시도</button>')}</div>`;
  } finally { main.removeAttribute('aria-busy'); }
}
if (page === 'not-found') notFound();
else if (page.startsWith('sailro-')) { /* 세일로 검증 화면은 /js/sailro/app.js가 맡는다. */ }
else if (page === 'document' || ['login','signup','forgot','reset','verify-email','confirmed','auth-error','welcome','settings','design-review'].includes(page)) { /* Server-rendered pages; member screens are run by auth-pages.js. */ }
else if (page === 'journey-not-found' || page === 'community-missing') main.innerHTML = `<section class="frame simple-page">${empty('항해 기록을 찾을 수 없어요', '항해일지가 비공개 상태이거나 주소가 바뀌었어요.', '<a class="button secondary" href="/discover">탐험</a>')}</section>`;
else if (page === 'unavailable') main.innerHTML = `<section class="frame simple-page">${empty('코스에 연결하지 못했어요', '잠시 후 다시 시도해주세요.', '<a class="button primary" href="">새로고침</a>')}</section>`;
else load();
