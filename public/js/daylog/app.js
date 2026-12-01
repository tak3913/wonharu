import { icon } from './icons.js';
import { renderMap } from './map.js';

const main = document.querySelector('#main');
const page = main.dataset.page;
const $ = id => document.getElementById(id);
const asset = name => `/assets/daylog/${name}`;
const escape = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const safeImage = value => {
  if (typeof value !== 'string' || !value) return asset('photo-fallback.svg');
  if (/^\/assets\/[\w./-]+$/.test(value)) return escape(value);
  try { const url = new URL(value); if (url.protocol === 'https:') return escape(url.href); } catch { /* Use the placeholder. */ }
  return asset('photo-fallback.svg');
};
const params = new URLSearchParams(location.search);
const state = {
  region: params.get('region') || '', category: params.get('category') || '',
  duration: '', stops: '', sort: 'popular', recommendation: 'seongsu', userId: null,
};
const categoryAll = { id: '', name: '전체', icon: 'tiles' };
const courseHref = course => `/courses/${encodeURIComponent(course.slug)}`;
const localDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
let catalog;
let scheduleCourse;
let recommendationsRequest;
let toastTimer;
const region = id => catalog.regions.find(item => item.id === id);
const theme = id => catalog.categories.find(item => item.id === id);
const course = slug => catalog.courses.find(item => item.slug === slug);
const minutes = value => !value ? '시간 미확인' : `${value >= 60 ? Math.floor(value / 60) + '시간' : ''}${value % 60 ? ' ' + value % 60 + '분' : ''}`.trim();
const searchParams = () => {
  const selected = new URLSearchParams();
  if (state.region) selected.set('region', state.region);
  if (state.category) selected.set('category', state.category);
  return selected.size ? '?' + selected : '';
};
const photo = (url, alt = '', loading = 'lazy') => `<img src="${safeImage(url)}" alt="${escape(alt)}" loading="${loading}" decoding="async">`;
const placeCount = item => `장소 ${item.stops.length}곳`;
const stat = (symbol, label, value) => `<span>${icon(symbol)}<span class="sr-only">${label} </span>${value}</span>`;
const metric = (symbol, value, label) => `<div>${icon(symbol)}<strong>${value}</strong><small>${label}</small></div>`;
const badge = label => `<span class="badge">${escape(label)}</span>`;
const sourceBadge = item => item.source === 'mock' ? badge('샘플 코스') : '';
const sectionTitle = (title, description, link = '') => `<div class="section-heading"><div><h2>${title}</h2><p>${description}</p></div>${link}</div>`;
const browseLink = (label = '모두 보기') => `<a class="text-link" href="/discover${searchParams()}">${label}</a>`;
const empty = (title, description, action = '') => `<div class="empty"><img src="${asset('compass.svg')}" alt="" width="40" height="40"><h2>${title}</h2><p>${description}</p>${action}</div>`;
const skeleton = () => `<div class="card-grid skeleton-grid" aria-hidden="true">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
const reactionKey = (type, userId = state.userId) => `daylog:${type}:v1${userId ? ':user:' + userId : ''}`;
function reactionSet(type) {
  try {
    const values = JSON.parse(localStorage.getItem(reactionKey(type)) || '[]');
    return new Set(Array.isArray(values) ? values.filter(value => typeof value === 'string') : []);
  } catch { return new Set(); }
}
const isMarked = (type, slug) => reactionSet(type).has(slug);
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
  <div class="card-reactions">${stat('heart', '좋아요', `<b data-like-count="${escape(item.slug)}">${item.likes + Number(isMarked('like', item.slug))}</b>`)}${stat('compass', '탐험 완료', item.completions)}</div>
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
const popularity = (left, right) => right.likes - left.likes;
const latest = (left, right) => right.publishedAt.localeCompare(left.publishedAt);
function matching() {
  return catalog.courses.filter(item => inRegion(item, state.region) && (!state.category || item.themes.includes(state.category)));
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
function feature(item) {
  const title = state.category && state.category !== 'date' ? `오늘의 ${theme(state.category).name} 추천`
    : item.themes.includes('date') ? '오늘의 가장 핫한 데이트' : `${region(item.region).name} 추천 코스`;
  return `<section class="content-section">
  ${sectionTitle(title, '한나절을 보낼 항로를 골라봤어요.')}
  <article class="featured">
    <div class="featured-photo">${photo(item.image, '', 'eager')}<div class="featured-caption"><span>${icon('pin')} 서울 · ${escape(region(item.region)?.name)}</span><h3>${escape(item.title)}</h3></div></div>
    <div class="feature-copy"><div class="tag-row">${sourceBadge(item)}${item.themes.map(id => badge(theme(id)?.name)).join('')}</div><p>${escape(item.description)}</p>
    <div class="feature-stops"><img src="${asset('sailboat.svg')}" width="35" height="35" alt="출발"><ol aria-label="방문 순서">${item.stops.map((stop, index) => `<li><span>${index + 1}</span><strong>${escape(stop.name)}</strong></li>`).join('')}</ol></div>
    <div class="feature-stats">${stat('heart', '좋아요', `<b data-like-count="${escape(item.slug)}">${item.likes + Number(isMarked('like', item.slug))}</b>`)}${stat('compass', '탐험 완료', item.completions)}${stat('clock', '소요 시간', minutes(item.duration))}</div>
    <a class="button primary" href="${courseHref(item)}">코스 상세 보기</a></div>
  </article></section>`;
}
function home() {
  main.innerHTML = `<section class="hero"><div class="frame hero-inner"><div class="hero-copy"><p class="eyebrow"><img src="${asset('compass.svg')}" alt=""> 서울에서 시작하는 하루</p><h1>오늘은 어디로<br class="mobile-break"> 떠나볼까요?</h1><p class="hero-slogan">누군가의 항로, 나만의 모험.</p>${regionSearch('home-search')}</div>
  <div class="hero-art" aria-hidden="true"><img class="hero-route" src="${asset('dotted-route.svg')}" alt=""><img class="hero-boat" src="${asset('sailboat.svg')}" alt=""><img class="hero-compass" src="${asset('compass.svg')}" alt=""><img class="hero-wave" src="${asset('wave-pattern.svg')}" alt=""><span class="hero-star one">✦</span><span class="hero-star two">✧</span></div>
  </div></section>
  <div class="frame home-content"><nav id="home-categories" class="category-strip" aria-label="코스 테마">${categoryFilter()}</nav>
  <div id="home-sections"></div>
  <section class="content-section recommendations"><div class="section-heading"><div><h2 id="region-heading"></h2><p>코스에 담긴 장소와 주변 공개 행사</p></div><label><span class="sr-only">장소 추천 지역</span><select id="recommendation-region">${regionOptions('neighborhood', state.recommendation)}</select></label></div>
  <div id="recommendation-content"></div></section></div>`;
  syncSearch = connectSearch('home-search');
  $('recommendation-region').addEventListener('change', event => { state.recommendation = event.target.value; loadRecommendations(); });
  renderHomeSections();
  loadRecommendations();
}
function renderHomeSections() {
  const items = matching();
  const popular = [...items].sort(popularity);
  const featured = popular.find(item => item.slug === catalog.featuredSlug) || popular.find(item => item.themes.includes('date')) || popular[0];
  for (const button of $('home-categories').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.category === state.category));
  $('home-sections').innerHTML = items.length ? `${feature(featured)}
  <section class="content-section">${sectionTitle('지금 인기 있는 항로', '좋아요를 많이 받은 코스를 둘러보세요.', browseLink())}${grid(popular.slice(0, 4))}</section>
  <section class="content-section">${sectionTitle('새로운 하루, 새로운 항로', '최근에 등록된 코스를 만나보세요.', browseLink())}${grid([...items].sort(latest).slice(0, 4), true)}</section>
  <section class="content-section">${sectionTitle('테마별 추천 코스', '오늘의 기분과 함께하는 사람에 맞춰 골라보세요.')}<div class="theme-grid">${catalog.categories.map(item => {
    const target = new URLSearchParams({ category: item.id }); if (state.region) target.set('region', state.region);
    return `<a href="/discover?${target}">${icon(item.icon)}<strong>${item.name}</strong><span>${items.filter(entry => entry.themes.includes(item.id)).length}개 코스</span></a>`;
  }).join('')}</div></section>` : empty('이 지역과 테마에 맞는 코스가 없어요', '다른 지역이나 테마를 선택해 보세요.', '<button class="button secondary" type="button" data-reset>필터 초기화</button>');
}
function regionOptions(type, selected = '') {
  return catalog.regions.filter(item => !type || item.type === type)
    .map(item => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${escape(item.name)}</option>`).join('');
}
function loadRecommendations() {
  recommendationsRequest?.abort();
  const controller = new AbortController();
  recommendationsRequest = controller;
  const selection = region(state.recommendation);
  const district = region(selection.parent);
  $('region-heading').textContent = `${selection.name}에서 발견하기`;
  const places = catalog.courses.filter(item => item.region === selection.id).flatMap(item => item.stops.map(stop => ({ item, stop }))).slice(0, 4);
  const content = $('recommendation-content');
  content.innerHTML = `<div class="recommendation-grid">${places.length ? places.map(({ item, stop }) => `<a href="${courseHref(item)}">${photo(stop.image)}<span><small>${escape(stop.kind)}${item.source === 'mock' ? ' · 샘플 장소' : ''}</small><strong>${escape(stop.name)}</strong></span></a>`).join('') : '<p class="inline-note">이 지역에 등록된 코스 장소가 아직 없습니다.</p>'}</div>
  <div class="local-events"><h3>${escape(district.name)} 공개 행사</h3><div id="local-event-results" aria-live="polite"><p>행사를 불러오는 중입니다.</p></div><a class="text-link" href="/explore?region=seoul&amp;districtCode=${district.id}">공연·전시 검색</a></div>`;
  const output = $('local-event-results');
  fetch(`/api/events?region=seoul&districtCode=${district.id}&upcoming=1&pageSize=3`, { signal: controller.signal })
    .then(response => { if (!response.ok) throw new Error(); return response.json(); })
    .then(({ events }) => { output.innerHTML = events.length ? `<ul>${events.map(item => `<li><a href="/events/${encodeURIComponent(item.id.replace(/^db:/, ''))}">${escape(item.title)}</a></li>`).join('')}</ul>` : '<p>현재 확인할 수 있는 공개 행사가 없습니다.</p>'; })
    .catch(() => { if (!controller.signal.aborted) output.innerHTML = '<p>공개 행사를 불러오지 못했습니다.</p><button type="button" data-retry-events>다시 시도</button>'; });
}
const durationOptions = [['', '전체 시간'], ['0-120', '2시간 이하'], ['121-240', '2–4시간'], ['241-9999', '4시간 초과']];
const stopOptions = [['', '전체 장소 수'], ['1-2', '1–2곳'], ['3-3', '3곳'], ['4-9999', '4곳 이상']];
const sortOptions = [['popular', '인기순'], ['recent', '최신순'], ['complete', '탐험 완료순']];
const selectOptions = values => values.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
function discover() {
  main.innerHTML = `<section class="discovery-intro"><div class="frame"><p class="eyebrow"><img src="${asset('compass.svg')}" alt=""> 서울 코스 탐험</p><h1>서울의 하루를 탐험해요</h1><p class="subhead">가보고 싶은 동네와 함께할 사람을 골라보세요.</p>${regionSearch('explore-search')}</div></section>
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
  <div id="course-results"></div></section></div>
  <dialog class="day-dialog filter-dialog" id="filter-dialog" aria-labelledby="filter-title"><header><h2 id="filter-title">코스 필터</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">${icon('close')}</button></header><div id="dialog-filter-slot"></div><button type="button" class="button primary" data-dismiss>결과 보기</button></dialog>`;
  syncSearch = connectSearch('explore-search');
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
  const sorter = { popular: popularity, recent: latest, complete: (a, b) => b.completions - a.completions };
  const results = matching().filter(item => inRange(item.duration, state.duration) && inRange(item.stops.length, state.stops)).sort(sorter[state.sort]);
  $('result-count').textContent = results.length + '개';
  $('course-results').innerHTML = results.length ? grid(results) : empty('조건에 맞는 코스가 없어요', '지역이나 필터를 바꾸어 다시 찾아보세요.', '<button type="button" class="button secondary" data-reset>필터 초기화</button>');
}
function detail(item) {
  const gallery = [...new Set([item.image, ...item.stops.map(stop => stop.image)].filter(Boolean))];
  main.innerHTML = `<div class="frame detail-page"><nav class="breadcrumbs" aria-label="현재 위치"><a href="/discover">탐험</a>${icon('chevron')}<span>${escape(region(item.region)?.name)}</span></nav>
  <section class="detail-top"><div class="detail-gallery"><div id="gallery-main">${photo(gallery[0], item.title + ' 대표 이미지', 'eager')}</div>
  ${gallery.length > 1 ? `<div class="gallery-thumbs" aria-label="코스 갤러리">${gallery.map((url, index) => `<button type="button" data-gallery="${index}" aria-pressed="${!index}" aria-label="코스 사진 ${index + 1} 보기">${photo(url)}</button>`).join('')}</div>` : ''}</div>
  <div class="detail-heading"><div class="tag-row">${sourceBadge(item)}${badge(region(item.region)?.name)}${item.themes.map(id => badge(theme(id)?.name)).join('')}</div><h1>${escape(item.title)}</h1><p>${escape(item.description)}</p>
  <div class="creator"><img src="${asset('default-boat.svg')}" alt="" width="44" height="44"><div><small>코스 제작자</small><strong>${escape(item.author)}</strong></div></div>
  <div class="detail-reactions">${reactionButton('like', item)}${reactionButton('bookmark', item)}${stat('heart', '좋아요 수', `<b data-like-count="${escape(item.slug)}">${item.likes + Number(isMarked('like', item.slug))}</b>`)}</div></div></section>
  <div class="detail-layout"><section aria-labelledby="itinerary-title"><div class="section-heading"><div><h2 id="itinerary-title">방문 장소</h2><p>첫 목적지부터 순서대로 둘러보세요.</p></div></div>
  ${item.source === 'mock' ? '<p class="sample-note">샘플 코스입니다. 사진은 생성 이미지이며 장소와 방문 시간은 예시입니다.</p>' : ''}
  <div class="route-start"><img src="${asset('departure.svg')}" alt="" width="38" height="38"><span>출발</span></div>
  <ol class="place-list">${item.stops.map((stop, index) => `<li><span class="stop-number" aria-hidden="true">${index + 1}</span><article class="place-card"><div class="place-media">${photo(stop.image)}</div><div class="place-copy"><div class="tag-row">${badge(stop.kind)}</div><h3>${escape(stop.name)}</h3><p class="place-address">${icon('pin')} ${escape(stop.address || '주소 미등록')}</p><p class="place-time">${icon('clock')} ${escape(stop.visitTime || '방문 시간 미정')} · ${minutes(stop.stayMinutes)} 체류</p><p>${escape(stop.note)}</p></div></article></li>`).join('')}</ol></section>
  <aside class="route-panel" aria-label="코스 요약 및 일정"><h2>항로 미리보기</h2>${renderMap(item)}
  <div class="route-metrics">${metric('clock', minutes(item.duration), '예상 소요 시간')}${metric('flag', item.stops.length + '곳', '방문 장소')}${metric('pin', item.distanceMeters ? (item.distanceMeters / 1000).toLocaleString('ko-KR') + ' km' : '미확인', '이동 거리')}</div>
  <button class="button primary" type="button" data-schedule="${escape(item.slug)}">${icon('calendar')} 일정에 추가</button>
  ${reactionButton('bookmark', item)}<button class="button unavailable" type="button" disabled aria-describedby="voyage-note"><img src="${asset('sailboat.svg')}" alt=""> 항해 시작</button><p id="voyage-note">항해 시작과 방문 기록은 준비 중입니다.</p></aside></div></div>`;
  main.querySelector('.gallery-thumbs')?.addEventListener('click', event => {
    const button = event.target.closest('[data-gallery]');
    if (!button) return;
    const index = Number(button.dataset.gallery);
    $('gallery-main').innerHTML = photo(gallery[index], item.title + ' 코스 사진 ' + (index + 1), 'eager');
    for (const thumb of button.parentElement.children) thumb.setAttribute('aria-pressed', String(thumb === button));
  });
}
function saved() {
  const bookmarks = reactionSet('bookmark');
  const items = catalog.courses.filter(item => bookmarks.has(item.slug));
  main.innerHTML = `<section class="frame simple-page"><p class="eyebrow"><img src="${asset('default-boat.svg')}" alt=""> 마이로그</p><h1>저장한 코스</h1>
    <p class="subhead">다시 보고 싶은 코스를 모아두세요. 저장과 좋아요는 이 브라우저에 보관됩니다.</p>
    ${items.length ? grid(items) : empty('저장한 코스가 없어요', '코스의 저장 버튼을 누르면 여기에 모입니다.', '<a class="button primary" href="/discover">코스 탐험</a>')}</section>`;
}
function create() {
  main.innerHTML = `<section class="frame simple-page"><h1>코스 만들기</h1>${empty('코스 제작은 준비 중입니다', '직접 코스를 만들고 공유하는 기능은 다음 단계에서 만날 수 있어요.', '<a class="button primary" href="/discover">코스 둘러보기</a>')}</section>`;
}
function notFound() {
  main.innerHTML = `<section class="frame simple-page"><h1>코스를 찾을 수 없어요</h1><p class="subhead">코스 주소를 확인하거나 탐험에서 다른 코스를 찾아보세요.</p><a class="button primary" href="/discover">코스 탐험</a></section>`;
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
    const pressed = isMarked(reaction, slug);
    const label = buttonLabels[reaction][Number(pressed)];
    button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-label', course(slug).title + ' ' + label);
    if (!button.classList.contains('card-bookmark')) button.querySelector('span').textContent = label;
  }
  for (const count of main.querySelectorAll('[data-like-count]')) {
    const item = course(count.dataset.likeCount);
    count.textContent = item.likes + Number(isMarked('like', item.slug));
  }
}
function toggleReaction(button) {
  const { reaction, course: slug } = button.dataset;
  const selection = reactionSet(reaction);
  const marked = !selection.delete(slug);
  if (marked) selection.add(slug);
  try { localStorage.setItem(reactionKey(reaction), JSON.stringify([...selection])); }
  catch { return toast('브라우저 저장소를 사용할 수 없습니다.'); }
  if (page === 'saved') {
    saved();
    (main.querySelector('.card-link') || main.querySelector('.empty a'))?.focus();
  } else updateReactions();
  toast(reaction === 'bookmark' ? (marked ? '코스를 저장했습니다.' : '코스 저장을 취소했습니다.') : (marked ? '좋아요를 눌렀습니다.' : '좋아요를 취소했습니다.'));
}
function openSchedule(item) {
  scheduleCourse = item;
  $('schedule-course').textContent = item.title;
  $('schedule-message').textContent = '';
  $('schedule-link').hidden = true;
  $('course-schedule').elements.date.value = localDate();
  $('schedule').showModal();
}
$('course-schedule').addEventListener('submit', event => {
  event.preventDefault();
  const date = new FormData(event.currentTarget).get('date');
  if (!scheduleCourse || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date || '')) {
    $('schedule-message').textContent = '방문 날짜를 확인해주세요.';
    return;
  }
  try {
    const item = scheduleCourse;
    const calendar = window.daylogCalendar;
    const id = 'course:' + item.slug;
    const added = calendar.add(calendar.keyFor(state.userId), date, { id, canonicalId: id, kind: 'course', genre: '코스', title: item.title, venue: region(item.region)?.name });
    $('schedule-message').textContent = added ? '내 일정에 추가했습니다.' : '이미 이 날짜에 추가한 코스입니다.';
    $('schedule-link').href = '/calendar?date=' + date;
    $('schedule-link').hidden = false;
  } catch { $('schedule-message').textContent = '일정을 추가하지 못했습니다. 브라우저 저장소를 확인해주세요.'; }
});
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.open) $(data.open)?.showModal();
  if ('dismiss' in data || data.close === 'authModal') button.closest('dialog')?.close();
  if (data.reaction) toggleReaction(button);
  if (data.schedule) openSchedule(course(data.schedule));
  if ('category' in data) { state.category = data.category; refresh(); }
  if ('reset' in data) {
    const focusWasInResults = Boolean(button.closest('.empty'));
    Object.assign(state, { region: '', category: '', duration: '', stops: '' });
    syncSearch(); refresh();
    if (focusWasInResults) (page === 'home' ? $('home-categories').querySelector('button') : $('course-sort'))?.focus();
  }
  if ('retryEvents' in data) loadRecommendations();
  if ('retryCatalog' in data) load();
});
document.addEventListener('error', event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement) || img.dataset.fallback) return;
  img.dataset.fallback = 'true';
  img.src = asset('photo-fallback.svg');
}, true);
window.addEventListener('duck-auth-changed', event => {
  state.userId = event.detail.userId;
  if (!catalog) return;
  if (page === 'saved') saved(); else updateReactions();
});
window.addEventListener('storage', event => {
  if (!catalog || (event.key && !['bookmark', 'like'].some(type => event.key === reactionKey(type)))) return;
  if (page === 'saved') saved(); else updateReactions();
});
window.addEventListener('pageshow', event => {
  if (!catalog || !event.persisted) return;
  if (page === 'saved') saved(); else updateReactions();
});
async function load() {
  main.setAttribute('aria-busy', 'true');
  main.innerHTML = `<div class="frame initial"><p role="status">코스를 불러오는 중입니다.</p>${skeleton()}</div>`;
  try {
    const response = await fetch('/api/daylog/courses');
    if (!response.ok) throw new Error();
    catalog = await response.json();
    if (!region(state.region)) state.region = '';
    if (!theme(state.category)) state.category = '';
    if (page === 'home') home();
    if (page === 'discover') discover();
    if (page === 'saved') saved();
    if (page === 'detail') {
      const selected = course(main.dataset.slug);
      if (selected) detail(selected); else notFound();
    }
  } catch {
    main.innerHTML = `<div class="frame simple-page">${empty('코스를 불러오지 못했어요', '잠시 후 다시 시도해주세요.', '<button class="button primary" type="button" data-retry-catalog>다시 시도</button>')}</div>`;
  } finally { main.removeAttribute('aria-busy'); }
}
if (page === 'create') create();
else if (page === 'not-found') notFound();
else load();
