const state = {
  year: new Date().getFullYear(), month: new Date().getMonth() + 1,
  pages: { performance: 0, exhibition: 0, database: 0 },
  events: { performance: [], exhibition: [], database: [] },
  hasMore: { performance: true, exhibition: true, database: true },
  sourceFilter: 'all', region: 'all', cityCode: '', districtCode: '', genre: '', regions: [], query: '', visibleCount: 8, loading: false, requestId: 0,
  selectedDate: null,
  dateLookup: { key: null, pages: { performance: 0, exhibition: 0, database: 0 }, events: { performance: [], exhibition: [], database: [] }, hasMore: { performance: true, exhibition: true, database: true }, loading: false, error: '', requestId: 0 },
};
const SAVED_KEY = 'duck-calendar:saved-events:v1';
const FAVORITE_KEY = 'duck-calendar:favorites:v1';
let activeSavedKey = SAVED_KEY;
let activeFavoriteKey = FAVORITE_KEY;
function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(activeSavedKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
let savedEvents = readSaved();
function readFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(activeFavoriteKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
let favorites = readFavorites();
function saveFavorites() {
  try { localStorage.setItem(activeFavoriteKey, JSON.stringify(favorites)); }
  catch { showStatus('찜한 행사를 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.', true); }
}
function toggleFavorite(show) {
  const key = favoriteKey(show);
  if (favorites[key]) delete favorites[key];
  else favorites[key] = { id: show.id, canonicalId: show.canonicalId, kind: show.kind, genre: show.genre, title: show.title, startDate: show.startDate, endDate: show.endDate, area: show.area, venue: show.venue, posterUrl: show.posterUrl };
  saveFavorites(); render(); renderFavorites();
}
function saveEvents() {
  try { localStorage.setItem(activeSavedKey, JSON.stringify(savedEvents)); }
  catch { showStatus('일정을 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.', true); }
}
window.addEventListener('duck-auth-changed', event => {
  const nextKey = event.detail.userId ? `${SAVED_KEY}:user:${event.detail.userId}` : SAVED_KEY;
  if (nextKey === activeSavedKey) return;
  activeSavedKey = nextKey;
  activeFavoriteKey = event.detail.userId ? `${FAVORITE_KEY}:user:${event.detail.userId}` : FAVORITE_KEY;
  savedEvents = readSaved();
  favorites = readFavorites();
  render();
  renderFavorites();
  if ($('dateModal').classList.contains('active')) renderDateModal();
});
const dateKey = day => `${state.year}-${String(state.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const savedFor = key => Array.isArray(savedEvents[key]) ? savedEvents[key] : [];
const canonicalKey = show => show.canonicalId || (/^PF\d+$/.test(show.id || '') ? `kopis:${show.id}` : show.id);
const favoriteKey = show => canonicalKey(show).startsWith('kopis:') ? canonicalKey(show).slice(6) : show.id;
const occursOn = (show, key) => {
  const day = key.replaceAll('-', '.');
  return Boolean(show.startDate && show.endDate && show.startDate <= day && day <= show.endDate);
};
let pendingShow = null;
function openDatePicker(show) {
  pendingShow = show;
  $('saveEventInfo').textContent = `${show.title} · ${show.startDate || '시작일 미확인'} ~ ${show.endDate || '종료일 미확인'}`;
  const input = $('saveEventDate');
  input.value = $('dateModal').classList.contains('active') && state.selectedDate && occursOn(show, state.selectedDate) ? state.selectedDate : '';
  input.min = /^\d{4}\.\d{2}\.\d{2}$/.test(show.startDate || '') ? show.startDate.replaceAll('.', '-') : '';
  input.max = /^\d{4}\.\d{2}\.\d{2}$/.test(show.endDate || '') ? show.endDate.replaceAll('.', '-') : '';
  $('saveEventMessage').textContent = '';
  $('saveEventModal').classList.add('active');
}
const $ = id => document.getElementById(id);
const DB_ID = /^db:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const detailPagePath = show => DB_ID.test(show?.id || '') ? `/events/${show.id.slice(3).toLowerCase()}` : null;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
// 목록 조회 기간(달력의 월 이동과 별개). 서버와 같은 규칙으로 최대 31일.
const MAX_RANGE_DAYS = 31;
const isoLocal = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (date, days) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
const shortDate = iso => `${Number(iso.slice(5, 7))}.${Number(iso.slice(8))}`;
function presetRange(preset, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = today.getDay();
  if (preset === 'weekend') {
    const from = dow === 0 ? today : addDays(today, 6 - dow);
    return { from: isoLocal(from), to: isoLocal(dow === 0 ? today : addDays(from, 1)) };
  }
  if (preset === 'week') return { from: isoLocal(today), to: isoLocal(addDays(today, dow === 0 ? 0 : 7 - dow)) };
  const offset = preset === 'next-month' ? 1 : 0;
  return { from: isoLocal(new Date(today.getFullYear(), today.getMonth() + offset, 1)), to: isoLocal(new Date(today.getFullYear(), today.getMonth() + offset + 1, 0)) };
}
function rangeLabel() {
  const { preset, from, to } = state.range;
  const span = from === to ? shortDate(from) : `${shortDate(from)}~${shortDate(to)}`;
  if (preset === 'month' || preset === 'next-month') return `${from.slice(0, 4)}년 ${Number(from.slice(5, 7))}월`;
  return `${({ weekend: '이번 주말', week: '이번 주' })[preset] || '선택 기간'}(${span})`;
}
state.range = { preset: 'month', ...presetRange('month') };
const allEvents = () => {
  const unique = new Map();
  for (const show of [...state.events.performance, ...state.events.exhibition, ...state.events.database]) {
    const key = canonicalKey(show);
    if (!unique.has(key) || show.source === 'database') unique.set(key, show);
  }
  return [...unique.values()].sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
};
const regionCode = show => {
  if (show.regionCode) return show.regionCode;
  const value = String(show.address || show.area || '').trim();
  if (/^서울(?:특별시)?(?:\s|$)/.test(value)) return '1100000000';
  if (/^경기(?:도)?(?:\s|$)/.test(value)) return '4100000000';
  if (/^인천(?:광역시)?(?:\s|$)/.test(value)) return '2800000000';
  return null;
};
const selectedRegionCode = () => ({ seoul: '1100000000', gyeonggi: '4100000000', incheon: '2800000000' })[state.region];
const matchesRegion = show =>
  (state.region === 'all' || regionCode(show) === selectedRegionCode()) &&
  (!state.cityCode || show.cityCode === state.cityCode) &&
  (!state.districtCode || show.districtCode === state.districtCode);
const matches = show =>
  (state.sourceFilter === 'all' || (state.sourceFilter === 'exhibition' ? show.kind === 'exhibition' : show.kind === 'performance')) &&
  (!state.genre || show.genre === state.genre) &&
  (!state.query || [show.title, show.venue, show.area, show.genre].some(value => String(value || '').toLocaleLowerCase('ko').includes(state.query)));
const filtered = () => allEvents().filter(show => regionCode(show) && matchesRegion(show) && matches(show));
const firstLook = () => {
  if (state.sourceFilter !== 'all' || state.query || state.region !== 'all' || state.genre) return [];
  const shows = allEvents().filter(show => regionCode(show));
  return shows.length >= 3 ? shows.slice(0, 3) : [];
};
const listEvents = () => {
  const featuredIds = new Set(firstLook().map(show => show.id));
  return filtered().filter(show => !featuredIds.has(show.id));
};

async function getJson(path) {
  let response;
  try { response = await fetch(path); }
  catch { throw new Error('인터넷 연결을 확인한 뒤 페이지를 새로고침해주세요.'); }
  const data = await response.json().catch(() => { throw new Error('정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'); });
  if (!response.ok) throw new Error(data.error || '문화정보를 불러오지 못했습니다.');
  return data;
}

function showStatus(message, error = false) {
  $('serviceStatus').textContent = message;
  $('serviceStatus').classList.toggle('error', error);
  $('retryShows').hidden = !error;
}

async function loadEvents(reset = true) {
  if (state.loading && !reset) return;
  const requestId = ++state.requestId;
  if (reset) {
    state.pages = { performance: 0, exhibition: 0, database: 0 };
    state.events = { performance: [], exhibition: [], database: [] };
    const preciseRegion = Boolean(state.cityCode || state.districtCode);
    state.hasMore = { performance: !preciseRegion, exhibition: !preciseRegion, database: true };
    render();
  }
  state.loading = true;
  $('loadMore').hidden = true;
  showStatus(`${rangeLabel()} 공연·전시 정보를 불러오는 중입니다.`);
  const targets = ['performance', 'exhibition', 'database'].filter(type => state.hasMore[type]);
  try {
    const results = await Promise.allSettled(targets.map(type => {
      const path = type === 'performance' ? '/api/shows' : type === 'exhibition' ? '/api/exhibitions' : '/api/events';
      const params = new URLSearchParams({ from: state.range.from, to: state.range.to, page: String(state.pages[type] + 1) });
      if (type === 'database') {
        params.set('region', state.region);
        if (state.cityCode) params.set('cityCode', state.cityCode);
        if (state.districtCode) params.set('districtCode', state.districtCode);
        if (state.query) params.set('q', state.query);
        if (state.genre) params.set('genre', state.genre);
      }
      return getJson(`${path}?${params}`);
    }));
    if (requestId !== state.requestId) return;
    const errors = [];
    results.forEach((result, index) => {
      const type = targets[index];
      if (result.status === 'rejected') {
        if (type !== 'database') errors.push(type === 'performance' ? '공연' : '전시');
        state.hasMore[type] = false;
        return;
      }
      const data = result.value;
      state.pages[type]++;
      state.events[type].push(...(type === 'performance' ? data.shows : type === 'exhibition' ? data.exhibitions : data.events));
      state.hasMore[type] = data.hasMore;
    });
    showStatus(errors.length ? `${errors.join('·')} 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.` : '', Boolean(errors.length));
  } finally {
    if (requestId === state.requestId) {
      state.loading = false; render();
      if ($('dateModal').classList.contains('active')) renderDateModal();
    }
  }
}

function render() {
  $('monthDisplay').textContent = `${state.year}년 ${state.month}월`;
  $('fullMonthDisplay').textContent = `${state.year}년 ${state.month}월`;
  renderCalendar();
  renderSidebar();
  renderCards();
  renderSavedSchedule();
  $('favoriteCount').textContent = Object.keys(favorites).length;
  $('favoriteCount').hidden = !Object.keys(favorites).length;
  $('clearFilters').hidden = !state.query && state.sourceFilter === 'all' && state.region === 'all' && !state.genre && state.range.preset === 'month';
  $('loadMore').hidden = state.loading || (state.visibleCount >= listEvents().length && !Object.values(state.hasMore).some(Boolean));
}

function updateRegionSelectors() {
  const province = ({ seoul: '서울특별시', gyeonggi: '경기도', incheon: '인천광역시' })[state.region];
  const rows = state.regions.filter(item => item.sido === province && item.name);
  const cityLabel = $('cityFilterLabel');
  const districtLabel = $('districtFilterLabel');
  const citySelect = $('cityFilter');
  const districtSelect = $('districtFilter');
  cityLabel.hidden = state.region !== 'gyeonggi';
  districtLabel.hidden = state.region === 'all';
  citySelect.replaceChildren(new Option('전체', ''));
  districtSelect.replaceChildren(new Option('전체', ''));
  if (state.region === 'gyeonggi') {
    const cities = rows.filter(item => /(?:시|군)$/.test(item.name));
    for (const city of cities) citySelect.add(new Option(city.name, city.code));
    citySelect.value = state.cityCode;
    const selected = cities.find(item => item.code === state.cityCode);
    if (selected) {
      for (const item of rows.filter(row => row.name.startsWith(selected.name) && row.name !== selected.name)) {
        districtSelect.add(new Option(item.name.slice(selected.name.length), item.code));
      }
    } else districtLabel.hidden = true;
  } else if (province) {
    for (const item of rows) districtSelect.add(new Option(item.name, item.code));
  }
  districtSelect.value = state.districtCode;
}

async function loadRegionOptions() {
  try { state.regions = (await getJson('/api/regions')).regions || []; updateRegionSelectors(); }
  catch { state.regions = []; }
}

function renderCalendar() {
  for (const id of ['calendarGrid', 'fullCalendarGrid']) renderCalendarGrid($(id));
}

function renderCalendarGrid(grid) {
  grid.replaceChildren();
  for (const day of ['일', '월', '화', '수', '목', '금', '토']) {
    const el = document.createElement('div'); el.className = 'day-header'; el.textContent = day; grid.append(el);
  }
  const first = new Date(state.year, state.month - 1, 1).getDay();
  const last = new Date(state.year, state.month, 0).getDate();
  for (let i = 0; i < first; i++) {
    const el = document.createElement('div'); el.className = 'day-cell other-month';
    el.textContent = new Date(state.year, state.month - 1, i - first + 1).getDate(); grid.append(el);
  }
  for (let day = 1; day <= last; day++) {
    const cell = document.createElement('button'); cell.type = 'button'; cell.className = 'day-cell';
    if (day === new Date().getDate() && state.month === new Date().getMonth() + 1 && state.year === new Date().getFullYear()) cell.classList.add('today');
    cell.innerHTML = `<span class="num">${day}</span>`;
    const key = dateKey(day);
    const list = savedFor(key);
    cell.setAttribute('aria-label', `${key}, 내 일정 ${list.length}개`);
    if (list.length) {
      const dot = document.createElement('span'); dot.className = 'saved-dot'; dot.setAttribute('aria-hidden', 'true'); cell.append(dot);
    }
    if (state.selectedDate === key) cell.classList.add('selected');
    cell.addEventListener('click', () => openDate(day)); grid.append(cell);
  }
  const count = 42 - first - last;
  for (let day = 1; day <= count; day++) { const el = document.createElement('div'); el.className = 'day-cell other-month'; el.textContent = day; grid.append(el); }
}

function makeCard(show) {
  const card = document.createElement('article'); card.className = 'event-card';
  // Published DB events have crawlable server-rendered pages; plain clicks still open the existing modal.
  const page = detailPagePath(show);
  const main = document.createElement(page ? 'a' : 'button'); main.className = 'card-main';
  if (page) main.href = page; else main.type = 'button';
  main.setAttribute('aria-label', `${show.title} 상세 보기`);
  main.addEventListener('click', event => {
    if (page && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    event.preventDefault(); openDetail(show.id);
  });
  const image = document.createElement('div'); image.className = 'event-image';
  if (show.posterUrl) {
    const img = document.createElement('img'); img.src = show.posterUrl; img.alt = `${show.title} 포스터`; img.loading = 'lazy';
    img.onerror = () => { img.remove(); image.classList.add('fallback'); };
    image.append(img);
  } else image.classList.add('fallback');
  const badge = document.createElement('span'); badge.className = 'event-type'; badge.textContent = show.source === 'database' ? ({ performance: '공연', festival: '축제', flea_market: '플리마켓', street_performance: '길거리 공연', indoor_performance: '실내 공연' })[show.category] || '공개 행사' : show.kind === 'exhibition' ? '문화정보 전시' : 'KOPIS 공연'; image.append(badge);
  const body = document.createElement('div'); body.className = 'event-body';
  const title = document.createElement('h3'); title.className = 'event-title'; title.textContent = show.title;
  const dates = document.createElement('p'); dates.className = 'event-meta event-date';
  const dateLabel = document.createElement('strong'); dateLabel.textContent = '기간';
  const dateValue = document.createElement('span'); dateValue.textContent = show.startDate && show.endDate ? `${show.startDate} ~ ${show.endDate}` : '정보 없음';
  dates.append(dateLabel, dateValue);
  const location = document.createElement('p'); location.className = 'event-meta event-place';
  const placeLabel = document.createElement('strong'); placeLabel.textContent = '장소';
  const placeValue = document.createElement('span'); placeValue.textContent = [show.area, show.venue].filter(Boolean).join(' · ') || '정보 없음';
  location.append(placeLabel, placeValue);
  const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = 'favorite-button'; favorite.textContent = favorites[favoriteKey(show)] ? '♥' : '♡'; favorite.setAttribute('aria-label', favorites[favoriteKey(show)] ? `${show.title} 찜 해제` : `${show.title} 찜하기`); favorite.setAttribute('aria-pressed', String(Boolean(favorites[favoriteKey(show)]))); favorite.addEventListener('click', () => toggleFavorite(show));
  body.append(title, dates, location); main.append(image, body); card.append(main, favorite); return card;
}

function renderCards() {
  const track = $('perfScrollTrack'); track.replaceChildren();
  const shows = listEvents();
  let summary = `${rangeLabel()} · ${state.region === 'all' ? '전체 지역' : $('regionFilter').selectedOptions[0].textContent} ${shows.length}건`;
  if (state.query) summary += ` · “${state.query}” 검색 결과`;
  $('resultSummary').textContent = summary;
  if (!shows.length) {
    const empty = document.createElement('p'); empty.className = 'empty-note';
    empty.textContent = state.loading ? '공연·전시 정보를 불러오는 중입니다.' : state.query ? '현재 불러온 행사 중 검색 결과가 없습니다.' : '현재 불러온 공연·전시가 없습니다.';
    track.append(empty); return;
  }
  for (const show of shows.slice(0, state.visibleCount)) track.append(makeCard(show));
}

function renderSidebar() {
  const container = $('trendingShows'); container.replaceChildren();
  const shows = firstLook();
  $('recommendations').hidden = shows.length < 3;
  $('recommendTitle').textContent = `${rangeLabel()} 일정 미리 보기`;
  for (const show of shows) container.append(makeCard(show));
}

function renderFavorites() {
  const container = $('favoritesList'); container.replaceChildren();
  const items = Object.values(favorites);
  if (!items.length) { const empty = document.createElement('p'); empty.className = 'empty-note'; empty.textContent = '찜한 행사가 없습니다. 공연·전시 카드의 ♡를 눌러보세요.'; container.append(empty); return; }
  for (const show of items) container.append(dateOption(show, 'favorite'));
}

function renderSavedSchedule() {
  const container = $('savedSchedule'); container.replaceChildren();
  const items = Object.entries(savedEvents)
    .flatMap(([date, events]) => Array.isArray(events) ? events.map(event => ({ date, ...event })) : [])
    .filter(item => item.date >= todayKey())
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  if (!items.length) {
    const note = document.createElement('p'); note.className = 'empty-note';
    note.textContent = '달력의 날짜를 눌러 공연·전시를 추가해보세요.';
    container.append(note); return;
  }
  for (const item of items) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'saved-schedule-item';
    button.innerHTML = `<strong>${escapeHtml(item.date.slice(5).replace('-', '월 '))}일</strong><span>${escapeHtml(item.title)}</span>`;
    button.addEventListener('click', () => {
      const [year, month, day] = item.date.split('-').map(Number);
      if (state.year !== year || state.month !== month) {
        state.year = year; state.month = month; render();
      }
      openDate(day);
    });
    container.append(button);
  }
}

function openDate(day) {
  state.selectedDate = dateKey(day);
  renderCalendar();
  $('calendarModal').classList.remove('active');
  renderDateModal();
  $('dateModal').classList.add('active');
  loadDateEvents(true);
}

async function loadDateEvents(reset = false) {
  const lookup = state.dateLookup;
  const key = state.selectedDate;
  if (!key || (lookup.loading && !reset)) return;
  const requestId = ++lookup.requestId;
  if (reset || lookup.key !== key) {
    lookup.key = key;
    lookup.pages = { performance: 0, exhibition: 0, database: 0 };
    lookup.events = { performance: [], exhibition: [], database: [] };
    const preciseRegion = Boolean(state.cityCode || state.districtCode);
    lookup.hasMore = { performance: !preciseRegion, exhibition: !preciseRegion, database: true };
  }
  lookup.loading = true; lookup.error = ''; renderDateModal();
  const targets = ['performance', 'exhibition', 'database'].filter(type => lookup.hasMore[type]);
  const results = await Promise.allSettled(targets.map(type => {
    const path = type === 'performance' ? '/api/shows' : type === 'exhibition' ? '/api/exhibitions' : '/api/events';
    const params = new URLSearchParams({ date: key, page: String(lookup.pages[type] + 1) });
    if (type === 'database') {
      params.set('region', state.region);
      if (state.cityCode) params.set('cityCode', state.cityCode);
      if (state.districtCode) params.set('districtCode', state.districtCode);
      if (state.genre) params.set('genre', state.genre);
    }
    return getJson(`${path}?${params}`);
  }));
  if (requestId !== lookup.requestId || key !== state.selectedDate) return;
  const errors = [];
  results.forEach((result, index) => {
    const type = targets[index];
    if (result.status === 'rejected') {
      if (type !== 'database') errors.push(type === 'performance' ? '공연' : '전시');
      lookup.hasMore[type] = false;
      return;
    }
    lookup.pages[type]++;
    lookup.events[type].push(...(type === 'performance' ? result.value.shows : type === 'exhibition' ? result.value.exhibitions : result.value.events));
    lookup.hasMore[type] = result.value.hasMore;
  });
  lookup.error = errors.length ? `${errors.join('·')} 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.` : '';
  lookup.loading = false;
  renderDateModal();
}

function addToDate(show, key = state.selectedDate) {
  if (!key || savedFor(key).some(item => canonicalKey(item) === canonicalKey(show))) return;
  savedEvents[key] = [...savedFor(key), {
    id: show.id, canonicalId: show.canonicalId, kind: show.kind, genre: show.genre, title: show.title,
    venue: show.venue, startDate: show.startDate, endDate: show.endDate, status: show.status,
  }];
  saveEvents(); render(); if ($('dateModal').classList.contains('active')) renderDateModal();
}

function removeFromDate(id) {
  const key = state.selectedDate;
  if (!key) return;
  savedEvents[key] = savedFor(key).filter(item => item.id !== id);
  if (!savedEvents[key].length) delete savedEvents[key];
  saveEvents(); render(); renderDateModal();
}

function renderDateModal() {
  const key = state.selectedDate;
  if (!key) return;
  const day = Number(key.slice(-2));
  $('modalDateTitle').textContent = `${state.month}월 ${day}일 내 일정`;
  const list = $('modalShowList'); list.replaceChildren();
  const heading = document.createElement('h4'); heading.className = 'date-section-title'; heading.textContent = '내가 추가한 일정'; list.append(heading);
  const selected = savedFor(key);
  if (!selected.length) { const p = document.createElement('p'); p.className = 'empty-note'; p.textContent = '아직 추가한 일정이 없습니다.'; list.append(p); }
  for (const show of selected) list.append(dateOption(show, 'remove'));
  const searchHeading = document.createElement('h4'); searchHeading.className = 'date-section-title'; searchHeading.textContent = '이날의 공연·전시 찾기'; list.append(searchHeading);
  const caveat = document.createElement('p'); caveat.className = 'calendar-note'; caveat.textContent = '행사 기간에 이 날짜가 포함된 공연·전시입니다. 실제 운영일과 회차는 상세 정보에서 확인하세요.'; list.append(caveat);
  const lookup = state.dateLookup;
  const dayEvents = new Map();
  for (const show of [...lookup.events.performance, ...lookup.events.exhibition, ...lookup.events.database]) {
    const id = canonicalKey(show);
    if (!dayEvents.has(id) || show.source === 'database') dayEvents.set(id, show);
  }
  const candidates = lookup.key === key ? [...dayEvents.values()]
    .filter(show => occursOn(show, key) && regionCode(show) && matchesRegion(show) && !selected.some(item => canonicalKey(item) === canonicalKey(show))) : [];
  if (lookup.loading) {
    const p = document.createElement('p'); p.className = 'empty-note'; p.textContent = '이날의 공연·전시를 찾는 중입니다.'; list.append(p);
  }
  if (lookup.error) {
    const p = document.createElement('p'); p.className = 'empty-note error'; p.textContent = lookup.error; list.append(p);
    const retry = document.createElement('button'); retry.className = 'user-btn'; retry.type = 'button'; retry.textContent = '다시 시도';
    retry.addEventListener('click', () => loadDateEvents(true)); list.append(retry);
  }
  if (!candidates.length) {
    const p = document.createElement('p'); p.className = 'empty-note';
    p.textContent = lookup.loading ? '' : lookup.error ? '표시 가능한 결과가 없습니다.' : '이 날짜에 표시할 공연·전시가 없습니다.';
    if (p.textContent) list.append(p);
  }
  for (const show of candidates) list.append(dateOption(show, 'add'));
  if (!lookup.loading && Object.values(lookup.hasMore).some(Boolean)) {
    const more = document.createElement('button'); more.className = 'user-btn'; more.type = 'button'; more.textContent = '이날의 공연·전시 더 보기';
    more.addEventListener('click', () => loadDateEvents(false)); list.append(more);
  }
}

function dateOption(show, action) {
  const row = document.createElement('div'); row.className = 'show-option-card';
  const info = document.createElement('div'); info.className = 'show-option-info';
  info.innerHTML = `<h5><span class="media-badge">${escapeHtml(show.genre || '공연')}</span> ${escapeHtml(show.title)}</h5><p>${escapeHtml([show.venue, show.startDate && show.endDate ? `${show.startDate} ~ ${show.endDate}` : '', show.status].filter(Boolean).join(' · '))}</p>`;
  const actions = document.createElement('div'); actions.className = 'date-option-actions';
  const detail = document.createElement('button'); detail.type = 'button'; detail.textContent = '정보 보기';
  detail.addEventListener('click', () => openDetail(show.id));
  actions.append(detail);
  if (action === 'add') {
    const add = document.createElement('button'); add.type = 'button'; add.textContent = '내 달력에 담기';
    add.addEventListener('click', () => openDatePicker(show)); actions.append(add);
  }
  if (action !== 'add') {
    const change = document.createElement('button'); change.type = 'button'; change.textContent = action === 'favorite' ? '찜 해제' : '삭제';
    change.className = 'date-remove';
    change.addEventListener('click', () => action === 'favorite' ? toggleFavorite(show) : removeFromDate(show.id));
    actions.append(change);
  }
  row.append(info, actions); return row;
}

async function openDetail(id, action = '') {
  $('showDetailTitle').textContent = '상세 정보';
  $('showDetailContent').innerHTML = '<p class="empty-note">상세 정보를 불러오는 중입니다.</p>';
  $('showDetailModal').classList.add('active');
  try {
    const exhibition = id.startsWith('culture:');
    const database = id.startsWith('db:');
    const path = database ? `/api/events/${encodeURIComponent(id.slice(3))}` : exhibition ? `/api/exhibitions/${encodeURIComponent(id.slice(8))}` : `/api/shows/${encodeURIComponent(id)}`;
    const data = await getJson(path);
    const show = database ? data.event : exhibition ? data.exhibition : data.show;
    if (!$('showDetailModal').classList.contains('active')) return;
    $('showDetailTitle').textContent = show.title;
    const fields = [
      ['분류', show.genre], [show.kind === 'exhibition' ? '전시 기간' : '공연 기간', `${show.startDate} ~ ${show.endDate}`],
      ['장소', show.venue], ['지역', show.area], ['상태', show.status],
      ['공연 시간', show.schedule], ['출연', show.cast], ['관람 시간', show.runtime],
      ['관람 연령', show.age], ['가격', show.price], ['주소', show.address], ['문의', show.phone], ['출처', show.sourceName],
    ];
    $('showDetailContent').innerHTML = `${show.posterUrl ? `<img class="detail-poster" src="${escapeHtml(show.posterUrl)}" alt="${escapeHtml(show.title)} 포스터">` : ''}${fields.filter(([, value]) => value).map(([label, value]) => `<p><strong>${label}</strong> ${escapeHtml(value)}</p>`).join('')}${show.synopsis ? `<p class="detail-synopsis">${escapeHtml(show.synopsis)}</p>` : ''}<div class="ticket-links">${(show.ticketLinks || []).map(link => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(link.name || '상세 정보')}</a>`).join('')}</div><p class="calendar-note">${exhibition ? '휴관일과 관람 시간은 전시관에서 최종 확인하세요.' : '표시된 날짜는 공연 기간입니다. 실제 회차·가격·예매 가능 여부는 예매처에서 다시 확인하세요.'}</p>`;
    if (/^\d{4}\.\d{2}\.\d{2}$/.test(show.startDate || '') && /^\d{4}\.\d{2}\.\d{2}$/.test(show.endDate || '')) {
      const save = document.createElement('button'); save.type = 'button'; save.className = 'primary-button detail-save'; save.textContent = '날짜 골라 내 달력에 담기';
      save.addEventListener('click', () => openDatePicker(show));
      $('showDetailContent').append(save);
    }
    const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = 'outline-button detail-favorite';
    const syncFavorite = () => {
      const on = Boolean(favorites[favoriteKey(show)]);
      favorite.textContent = on ? '♥ 찜 해제' : '♡ 찜하기'; favorite.setAttribute('aria-pressed', String(on));
    };
    syncFavorite();
    favorite.addEventListener('click', () => { toggleFavorite(show); syncFavorite(); });
    $('showDetailContent').append(favorite);
    const page = detailPagePath(show);
    if (page) {
      const link = document.createElement('a'); link.className = 'text-button detail-page-link'; link.href = page; link.textContent = '상세 페이지 열기';
      $('showDetailContent').append(link);
    }
    if (action === 'save') $('showDetailContent').querySelector('.detail-save')?.click();
    if (action === 'favorite') favorite.focus();
  } catch (error) {
    $('showDetailContent').innerHTML = `<p class="empty-note">${escapeHtml(error.message)}</p><button class="user-btn" id="retryDetail" type="button">다시 시도</button>`;
    $('retryDetail').addEventListener('click', () => openDetail(id, action));
  }
}

// 전시 데이터(문화포털)에는 세부 장르가 없어 전시만 볼 때는 공연 장르 필터를 숨기고 해제한다.
function syncGenreFilter() {
  const exhibitionOnly = state.sourceFilter === 'exhibition';
  $('genreFilterLabel').hidden = exhibitionOnly;
  if (!exhibitionOnly || !state.genre) return false;
  state.genre = ''; $('genreFilter').value = '';
  return true;
}

// 달력의 월 이동은 내 일정 달력만 바꾸고, 공연·전시 목록은 '기간' 필터로 따로 정한다.
function shiftMonth(delta) {
  state.month += delta;
  if (state.month < 1) { state.month = 12; state.year--; }
  if (state.month > 12) { state.month = 1; state.year++; }
  render();
}
function applyRange(preset, custom) {
  const range = preset === 'custom' ? custom : presetRange(preset);
  state.range = { preset, ...range };
  $('periodFromLabel').hidden = $('periodToLabel').hidden = preset !== 'custom';
  $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to;
  state.visibleCount = 8; loadEvents();
}
function customRangeChanged() {
  const from = $('periodFrom').value; const to = $('periodTo').value;
  $('periodTo').min = from || '';
  $('periodTo').max = from ? isoLocal(addDays(new Date(`${from}T00:00:00`), MAX_RANGE_DAYS - 1)) : '';
  if (!from || !to) return;
  const days = (new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000 + 1;
  if (days < 1) { $('resultSummary').textContent = '종료일을 시작일 이후로 선택해주세요.'; return; }
  if (days > MAX_RANGE_DAYS) { $('resultSummary').textContent = `기간은 최대 ${MAX_RANGE_DAYS}일까지 선택할 수 있습니다.`; return; }
  applyRange('custom', { from, to });
}
$('periodFilter').addEventListener('change', event => {
  if (event.target.value === 'custom') {
    $('periodFromLabel').hidden = $('periodToLabel').hidden = false;
    $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to;
    customRangeChanged(); return;
  }
  applyRange(event.target.value);
});
$('periodFrom').addEventListener('change', customRangeChanged);
$('periodTo').addEventListener('change', customRangeChanged);
for (const id of ['prevMonth', 'prevMonthFull']) $(id).addEventListener('click', () => shiftMonth(-1));
for (const id of ['nextMonth', 'nextMonthFull']) $(id).addEventListener('click', () => shiftMonth(1));
$('legacyFilters').addEventListener('click', event => {
  const button = event.target.closest('[data-source]'); if (!button) return;
  state.sourceFilter = button.dataset.source;
  for (const filter of $('legacyFilters').querySelectorAll('button')) filter.classList.toggle('active', filter === button);
  state.visibleCount = 8;
  if (syncGenreFilter()) loadEvents(); else render();
});
$('searchForm').addEventListener('submit', event => {
  event.preventDefault();
  state.query = $('searchInput').value.trim().toLocaleLowerCase('ko');
  state.visibleCount = 8;
  loadEvents(); $('eventListSection').scrollIntoView({ behavior: 'smooth' });
});
$('searchInput').addEventListener('search', () => { if (!$('searchInput').value) { state.query = ''; loadEvents(); } });
$('clearFilters').addEventListener('click', () => {
  state.query = ''; state.sourceFilter = 'all'; state.region = 'all'; state.cityCode = ''; state.districtCode = ''; state.genre = ''; state.visibleCount = 8;
  state.range = { preset: 'month', ...presetRange('month') }; $('periodFilter').value = 'month'; $('periodFromLabel').hidden = $('periodToLabel').hidden = true;
  $('searchInput').value = '';
  $('regionFilter').value = 'all'; updateRegionSelectors();
  $('genreFilter').value = '';
  for (const filter of $('legacyFilters').querySelectorAll('button')) filter.classList.toggle('active', filter.dataset.source === 'all');
  syncGenreFilter();
  loadEvents();
});
$('regionFilter').addEventListener('change', event => {
  state.region = event.target.value; state.cityCode = ''; state.districtCode = '';
  state.visibleCount = 8; updateRegionSelectors(); loadEvents();
});
$('cityFilter').addEventListener('change', event => {
  state.cityCode = event.target.value; state.districtCode = '';
  state.visibleCount = 8; updateRegionSelectors(); loadEvents();
});
$('districtFilter').addEventListener('change', event => {
  state.districtCode = event.target.value; state.visibleCount = 8; loadEvents();
});
$('genreFilter').addEventListener('change', event => {
  state.genre = event.target.value; state.visibleCount = 8; loadEvents();
  if ($('dateModal').classList.contains('active')) loadDateEvents(true);
});
$('loadMore').addEventListener('click', () => {
  if (state.visibleCount < listEvents().length) { state.visibleCount += 8; render(); }
  else loadEvents(false);
});
$('retryShows').addEventListener('click', () => loadEvents());
$('calendarButton').addEventListener('click', () => $('calendarModal').classList.add('active'));
$('openFullCalendar').addEventListener('click', () => $('calendarModal').classList.add('active'));
$('exploreButton').addEventListener('click', () => $('eventListSection').scrollIntoView({ behavior: 'smooth' }));
$('favoritesButton').addEventListener('click', () => { renderFavorites(); $('favoritesModal').classList.add('active'); });
$('saveEventForm').addEventListener('submit', event => {
  event.preventDefault();
  if (!pendingShow) return;
  const key = $('saveEventDate').value;
  if (!key || !occursOn(pendingShow, key)) { $('saveEventMessage').textContent = '행사 기간 안의 날짜를 선택해주세요.'; return; }
  if (savedFor(key).some(item => canonicalKey(item) === canonicalKey(pendingShow))) { $('saveEventMessage').textContent = '이미 이 날짜에 저장한 행사입니다.'; return; }
  $('dateModal').classList.remove('active');
  state.selectedDate = key;
  addToDate(pendingShow, key);
  $('saveEventModal').classList.remove('active');
  $('showDetailModal').classList.remove('active');
  const [year, month] = key.split('-').map(Number);
  if (state.year !== year || state.month !== month) { state.year = year; state.month = month; render(); }
  else render();
  $('calendarSection').scrollIntoView({ behavior: 'smooth' });
});
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => $(button.dataset.close).classList.remove('active'));
for (const overlay of document.querySelectorAll('.modal-overlay')) overlay.addEventListener('click', event => { if (event.target === overlay) overlay.classList.remove('active'); });
const OAUTH_VIEW_KEY = 'duck-calendar:oauth-view:v1';
window.addEventListener('duck-before-oauth', () => {
  const { year, month, sourceFilter, region, cityCode, districtCode, genre, query, selectedDate, range } = state;
  const modal = ['calendarModal', 'favoritesModal', 'dateModal'].find(id => $(id).classList.contains('active'));
  sessionStorage.setItem(OAUTH_VIEW_KEY, JSON.stringify({ at: Date.now(), year, month, sourceFilter, region, cityCode, districtCode, genre, query, selectedDate, range, modal }));
});
function restoreOAuthView() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(OAUTH_VIEW_KEY));
    sessionStorage.removeItem(OAUTH_VIEW_KEY);
    if (!saved || !Number.isFinite(saved.at) || Date.now() - saved.at > 15 * 60 * 1000 || saved.at > Date.now()) return;
    if (Number.isInteger(saved.year) && saved.year >= 1900 && saved.year <= 9999) state.year = saved.year;
    if (Number.isInteger(saved.month) && saved.month >= 1 && saved.month <= 12) state.month = saved.month;
    if (['all', 'performance', 'exhibition'].includes(saved.sourceFilter)) state.sourceFilter = saved.sourceFilter;
    if (['all', 'seoul', 'gyeonggi', 'incheon'].includes(saved.region)) state.region = saved.region;
    for (const key of ['cityCode', 'districtCode', 'genre', 'query']) if (typeof saved[key] === 'string') state[key] = saved[key];
    if (/^\d{4}-\d{2}-\d{2}$/.test(saved.selectedDate)) state.selectedDate = saved.selectedDate;
    if (saved.range && /^\d{4}-\d{2}-\d{2}$/.test(saved.range.from) && /^\d{4}-\d{2}-\d{2}$/.test(saved.range.to) && saved.range.from <= saved.range.to
      && ['weekend', 'week', 'month', 'next-month', 'custom'].includes(saved.range.preset)) {
      state.range = saved.range.preset === 'custom' ? saved.range : { preset: saved.range.preset, ...presetRange(saved.range.preset) };
      $('periodFilter').value = state.range.preset; $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to;
      $('periodFromLabel').hidden = $('periodToLabel').hidden = state.range.preset !== 'custom';
    }
    $('searchInput').value = state.query; $('regionFilter').value = state.region; $('genreFilter').value = state.genre;
    for (const button of $('legacyFilters').querySelectorAll('button')) button.classList.toggle('active', button.dataset.source === state.sourceFilter);
    syncGenreFilter();
    if (saved.modal === 'dateModal' && state.selectedDate) { $(saved.modal).classList.add('active'); loadDateEvents(true); }
    else if (['calendarModal', 'favoritesModal'].includes(saved.modal)) { $(saved.modal).classList.add('active'); renderFavorites(); }
  } catch { /* Calendar remains usable when browser storage is unavailable. */ }
}
restoreOAuthView();
// Links from server-rendered event pages: /?detail=<id>&action=save|favorite opens the existing modal.
function openLinkedDetail() {
  const params = new URLSearchParams(location.search);
  const id = params.get('detail') || '';
  if (!DB_ID.test(id) && !/^PF\d{6,}$/.test(id) && !/^culture:\d{1,12}$/.test(id)) return;
  const action = ['save', 'favorite'].includes(params.get('action')) ? params.get('action') : '';
  history.replaceState(null, '', location.pathname);
  openDetail(id, action);
}
render(); loadRegionOptions(); loadEvents(); openLinkedDetail();
