// 덕질달력 화면 스크립트. 홈(/)과 공연·전시 찾기(/explore)가 같은 카드·모달·저장 로직을 공유한다.
// 저장 형식(localStorage 키·값)은 기존과 동일하게 유지한다.
const $ = id => document.getElementById(id);
const on = (id, type, handler) => { const element = $(id); if (element) element.addEventListener(type, handler); };
const PAGE = document.querySelector('main')?.dataset.page || 'home';
const CATEGORY_NAMES = { festival: '축제', flea_market: '플리마켓', street_performance: '길거리 공연', indoor_performance: '실내 공연', performance: '공연' };
const PERFORMANCE_CATEGORIES = ['performance', 'indoor_performance', 'street_performance'];
const TYPE_NAMES = { all: '전체 행사', performance: '공연', exhibition: '전시', ...CATEGORY_NAMES };
const DB_ID = /^db:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const isoLocal = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (date, days) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
const shortDate = iso => `${Number(iso.slice(5, 7))}.${Number(iso.slice(8))}`;
const todayKey = () => isoLocal(new Date());
const dotted = iso => iso.replaceAll('-', '.');
const MAX_RANGE_DAYS = 31;

const state = {
  year: new Date().getFullYear(), month: new Date().getMonth() + 1, selectedDate: null,
  // 탐색 페이지 상태
  pages: { performance: 0, exhibition: 0, database: 0 },
  events: { performance: [], exhibition: [], database: [] },
  hasMore: { performance: true, exhibition: true, database: true },
  type: 'all', region: 'all', cityCode: '', districtCode: '', genre: '', regions: [], query: '', sort: 'start',
  visibleCount: 12, loading: false, requestId: 0,
  // 홈 카테고리 모달
  categoryModal: { category: '', page: 0, events: [], hasMore: false, loading: false, requestId: 0 },
  dateLookup: { key: null, pages: { performance: 0, exhibition: 0, database: 0 }, events: { performance: [], exhibition: [], database: [] }, hasMore: { performance: true, exhibition: true, database: true }, loading: false, error: '', requestId: 0 },
};

// ---------- 저장(내 달력·찜) ----------
const SAVED_KEY = daylogCalendar.keyFor(null);
const FAVORITE_KEY = 'duck-calendar:favorites:v1';
let activeSavedKey = SAVED_KEY;
let activeFavoriteKey = FAVORITE_KEY;
function readObject(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  catch { return {}; }
}
let savedEvents = daylogCalendar.read(activeSavedKey);
let favorites = readObject(activeFavoriteKey);
let courseSchedule = {};
let scheduleRequestId = 0;
let calendarUserId = null;
function persist(key, value, failure) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { notify(failure, true); return false; }
}
const savedFor = key => {
  const online = courseSchedule[key] || [];
  const local = daylogCalendar.onDate(savedEvents, key);
  return local.filter(item => !online.some(entry => entry.id === item.id)).concat(online);
};
const canonicalKey = daylogCalendar.identity;
const favoriteKey = show => canonicalKey(show).startsWith('kopis:') ? canonicalKey(show).slice(6) : show.id;
const occursOn = (show, key) => Boolean(show.startDate && show.endDate && show.startDate <= dotted(key) && dotted(key) <= show.endDate);
const hasValidPeriod = show => /^\d{4}\.\d{2}\.\d{2}$/.test(show.startDate || '') && /^\d{4}\.\d{2}\.\d{2}$/.test(show.endDate || '');
const detailPagePath = show => DB_ID.test(show?.id || '') ? `/events/${show.id.slice(3).toLowerCase()}` : null;

function toggleFavorite(show) {
  const key = favoriteKey(show);
  if (favorites[key]) delete favorites[key];
  else favorites[key] = { id: show.id, canonicalId: show.canonicalId, kind: show.kind, genre: show.genre, title: show.title, startDate: show.startDate, endDate: show.endDate, area: show.area, venue: show.venue, posterUrl: show.posterUrl };
  persist(activeFavoriteKey, favorites, '찜한 행사를 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.');
  refreshAll();
}
function addToDate(show, key) {
  if (!key) return false;
  try {
    const added = daylogCalendar.add(activeSavedKey, key, { id: show.id, canonicalId: show.canonicalId, kind: show.kind, genre: show.genre, title: show.title,
      venue: show.venue, startDate: show.startDate, endDate: show.endDate, status: show.status });
    savedEvents = daylogCalendar.read(activeSavedKey);
    return added;
  } catch {
    notify('일정을 저장하지 못했습니다. 브라우저 저장 공간을 확인해주세요.', true);
    return false;
  }
}
function removeFromDate(key, id) {
  try {
    daylogCalendar.remove(activeSavedKey, key, id);
    savedEvents = daylogCalendar.read(activeSavedKey);
    refreshAll();
  } catch { notify('일정을 삭제하지 못했습니다. 브라우저 저장 공간을 확인해주세요.', true); }
}
async function loadCourseSchedule() {
  if (PAGE !== 'calendar' || !calendarUserId) return;
  const requestId = ++scheduleRequestId;
  try {
    const token = window.daylogAuth?.token();
    const response = await fetch('/api/daylog/schedule', { headers: { Authorization: 'Bearer ' + token } });
    if (!response.ok) throw new Error();
    const rows = await response.json();
    if (requestId !== scheduleRequestId) return;
    courseSchedule = {};
    for (const item of rows) {
      (courseSchedule[item.date] ||= []).push({ id: 'course:' + item.slug, kind: 'course',
        genre: '코스', title: item.title, duration: item.duration, courseId: item.courseId });
    }
    refreshAll();
  } catch { if (requestId === scheduleRequestId) notify('코스 일정을 불러오지 못했습니다. 새로고침해 다시 시도해주세요.', true); }
}
async function removeCourseSchedule(key, show, button) {
  const userId = calendarUserId;
  button.disabled = true;
  try {
    const response = await fetch('/api/daylog/schedule/' + encodeURIComponent(show.courseId) + '/' + key, {
      method: 'DELETE', headers: { Authorization: 'Bearer ' + window.daylogAuth.token() },
    });
    if (!response.ok) throw new Error();
    if (calendarUserId === userId) {
      courseSchedule[key] = courseSchedule[key].filter(item => item.courseId !== show.courseId);
      if (daylogCalendar.onDate(savedEvents, key).some(item => item.id === show.id)) removeFromDate(key, show.id);
      else refreshAll();
      void loadCourseSchedule();
    }
  } catch { if (calendarUserId === userId) notify('코스 일정을 삭제하지 못했습니다.', true); }
  finally { button.disabled = false; }
}
window.addEventListener('duck-auth-changed', event => {
  const nextKey = daylogCalendar.keyFor(event.detail.userId);
  if (nextKey === activeSavedKey) return;
  scheduleRequestId++;
  courseSchedule = {};
  calendarUserId = event.detail.userId;
  activeSavedKey = nextKey;
  activeFavoriteKey = calendarUserId ? `${FAVORITE_KEY}:user:${event.detail.userId}` : FAVORITE_KEY;
  savedEvents = daylogCalendar.read(activeSavedKey);
  favorites = readObject(activeFavoriteKey);
  refreshAll();
  void loadCourseSchedule();
});
window.addEventListener('pageshow', event => { if (event.persisted) void loadCourseSchedule(); });

// ---------- 공통 유틸 ----------
async function getJson(path) {
  let response;
  try { response = await fetch(path); }
  catch { throw new Error('인터넷 연결을 확인한 뒤 페이지를 새로고침해주세요.'); }
  const data = await response.json().catch(() => { throw new Error('정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'); });
  if (!response.ok) throw new Error(data.error || '문화정보를 불러오지 못했습니다.');
  return data;
}
function showStatus(message, error = false) {
  if (!$('serviceStatus')) return;
  $('serviceStatus').textContent = message;
  $('serviceStatus').classList.toggle('error', error);
  $('retryShows').hidden = !error;
}
let toastTimer;
function notify(message, error = false) {
  const toast = $('toast'); if (!toast) return;
  toast.textContent = message; toast.classList.toggle('error', error); toast.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
}
const regionCode = show => {
  if (show.regionCode) return show.regionCode;
  const value = String(show.address || show.area || '').trim();
  if (/^서울(?:특별시)?(?:\s|$)/.test(value)) return '1100000000';
  if (/^경기(?:도)?(?:\s|$)/.test(value)) return '4100000000';
  if (/^인천(?:광역시)?(?:\s|$)/.test(value)) return '2800000000';
  return null;
};
const normalizedTitle = title => String(title || '').toLocaleLowerCase('ko').replace(/[\s\p{P}\p{S}]/gu, '');
// 출처가 다른 같은 행사: KOPIS ID 연결(canonicalId) 또는 같은 제목+같은 시작일이면 관리자 검토를 거친 DB 행사를 남긴다.
function dedupe(list) {
  const byKey = new Map();
  const byTitle = new Map();
  for (const show of list) {
    const titleKey = `${normalizedTitle(show.title)}|${show.startDate || ''}`;
    const existing = byKey.get(canonicalKey(show)) || byTitle.get(titleKey);
    if (existing && existing.source === 'database') continue;
    if (existing) { byKey.delete(canonicalKey(existing)); byTitle.delete(`${normalizedTitle(existing.title)}|${existing.startDate || ''}`); }
    byKey.set(canonicalKey(show), show); byTitle.set(titleKey, show);
  }
  return [...byKey.values()];
}
const badgeText = show => show.source === 'database' ? (CATEGORY_NAMES[show.category] || '공개 행사') : show.kind === 'exhibition' ? '문화정보 전시' : 'KOPIS 공연';

// ---------- 카드(홈 모달·이번 달 공연·탐색 페이지 공용) ----------
function makeCard(show) {
  const card = document.createElement('article'); card.className = 'event-card';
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
    const img = document.createElement('img'); img.src = show.posterUrl; img.alt = `${show.title} 포스터`; img.loading = 'lazy'; img.decoding = 'async';
    img.onerror = () => { img.remove(); image.classList.add('fallback'); };
    image.append(img);
  } else image.classList.add('fallback');
  const badge = document.createElement('span'); badge.className = 'event-type'; badge.textContent = badgeText(show); image.append(badge);
  const body = document.createElement('div'); body.className = 'event-body';
  const title = document.createElement('h3'); title.className = 'event-title'; title.textContent = show.title;
  const meta = (label, value, className) => {
    const row = document.createElement('p'); row.className = `event-meta ${className}`;
    const strong = document.createElement('strong'); strong.textContent = label;
    const span = document.createElement('span'); span.textContent = value || '정보 없음';
    row.append(strong, span); return row;
  };
  body.append(title,
    meta('기간', show.startDate && show.endDate ? `${show.startDate} ~ ${show.endDate}` : '', 'event-date'),
    meta('장소', [show.venue].filter(Boolean).join(''), 'event-place'),
    meta('지역', [show.regionName, show.area !== show.regionName ? show.area : null].filter(Boolean).join(' '), 'event-area'));
  main.append(image, body);
  const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = 'favorite-button';
  const liked = Boolean(favorites[favoriteKey(show)]);
  favorite.textContent = liked ? '♥' : '♡'; favorite.setAttribute('aria-label', liked ? `${show.title} 찜 해제` : `${show.title} 찜하기`); favorite.setAttribute('aria-pressed', String(liked));
  favorite.addEventListener('click', () => toggleFavorite(show));
  card.append(main, favorite);
  if (hasValidPeriod(show)) {
    const actions = document.createElement('div'); actions.className = 'card-actions';
    const save = document.createElement('button'); save.type = 'button'; save.className = 'card-save'; save.textContent = '+ 달력에 담기';
    save.setAttribute('aria-label', `${show.title} 내 달력에 담기`);
    save.addEventListener('click', () => openDatePicker(show));
    actions.append(save); card.append(actions);
  }
  return card;
}
function emptyNote(text) { const p = document.createElement('p'); p.className = 'empty-note'; p.textContent = text; return p; }

// ---------- 상세·날짜 선택·찜 모달 ----------
let pendingShow = null;
function openDatePicker(show) {
  pendingShow = show;
  $('saveEventInfo').textContent = `${show.title} · ${show.startDate || '시작일 미확인'} ~ ${show.endDate || '종료일 미확인'}`;
  const input = $('saveEventDate');
  input.value = state.selectedDate && occursOn(show, state.selectedDate) ? state.selectedDate : (occursOn(show, todayKey()) ? todayKey() : '');
  input.min = hasValidPeriod(show) ? show.startDate.replaceAll('.', '-') : '';
  input.max = hasValidPeriod(show) ? show.endDate.replaceAll('.', '-') : '';
  $('saveEventMessage').textContent = '';
  $('saveEventModal').classList.add('active');
}
on('saveEventForm', 'submit', event => {
  event.preventDefault();
  if (!pendingShow) return;
  const key = $('saveEventDate').value;
  if (!key || !occursOn(pendingShow, key)) { $('saveEventMessage').textContent = '행사 기간 안의 날짜를 선택해주세요.'; return; }
  if (savedFor(key).some(item => canonicalKey(item) === canonicalKey(pendingShow))) { $('saveEventMessage').textContent = '이미 이 날짜에 저장한 행사입니다.'; return; }
  if (!addToDate(pendingShow, key)) return;
  $('saveEventModal').classList.remove('active');
  $('showDetailModal').classList.remove('active');
  const [year, month] = key.split('-').map(Number);
  state.year = year; state.month = month; state.selectedDate = key;
  refreshAll();
  notify(PAGE === 'home' ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일에 담았습니다.` : `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일 내 달력에 담았습니다. ‘내 달력’ 탭에서 확인하세요.`);
});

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
      ['분류', [database ? CATEGORY_NAMES[show.category] : null, show.genre].filter(Boolean).join(' · ')],
      [show.kind === 'exhibition' ? '전시 기간' : '기간', show.startDate && show.endDate ? `${show.startDate} ~ ${show.endDate}` : ''],
      ['장소', show.venue], ['지역', show.area], ['상태', show.status],
      ['운영·공연 시간', show.schedule], ['출연', show.cast], ['관람 시간', show.runtime],
      ['관람 연령', show.age], ['가격', show.price], ['주소', show.address], ['문의', show.phone], ['출처', show.sourceName],
    ];
    $('showDetailContent').innerHTML = `${show.posterUrl ? `<img class="detail-poster" src="${escapeHtml(show.posterUrl)}" alt="${escapeHtml(show.title)} 포스터">` : ''}${fields.filter(([, value]) => value).map(([label, value]) => `<p><strong>${label}</strong> ${escapeHtml(value)}</p>`).join('')}${show.synopsis ? `<p class="detail-synopsis">${escapeHtml(show.synopsis)}</p>` : ''}<div class="ticket-links">${(show.ticketLinks || []).map(link => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(link.name || '상세 정보')}</a>`).join('')}</div><p class="calendar-note">${exhibition ? '휴관일과 관람 시간은 전시관에서 최종 확인하세요.' : '표시된 날짜는 행사 기간입니다. 실제 회차·가격·예매 가능 여부는 주최 측이나 예매처에서 다시 확인하세요.'}</p>`;
    const detailActions = document.createElement('div'); detailActions.className = 'detail-modal-actions';
    if (hasValidPeriod(show)) {
      const save = document.createElement('button'); save.type = 'button'; save.className = 'primary-button detail-save'; save.textContent = '날짜 골라 내 달력에 담기';
      save.addEventListener('click', () => openDatePicker(show)); detailActions.append(save);
    }
    const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = 'outline-button detail-favorite';
    const syncFavorite = () => { const liked = Boolean(favorites[favoriteKey(show)]); favorite.textContent = liked ? '♥ 찜 해제' : '♡ 찜하기'; favorite.setAttribute('aria-pressed', String(liked)); };
    syncFavorite();
    favorite.addEventListener('click', () => { toggleFavorite(show); syncFavorite(); });
    detailActions.append(favorite);
    const page = detailPagePath(show);
    if (page) { const link = document.createElement('a'); link.className = 'text-button detail-page-link'; link.href = page; link.textContent = '상세 페이지 열기'; detailActions.append(link); }
    $('showDetailContent').append(detailActions);
    if (action === 'save') detailActions.querySelector('.detail-save')?.click();
    if (action === 'favorite') favorite.focus();
  } catch (error) {
    $('showDetailContent').innerHTML = `<p class="empty-note">${escapeHtml(error.message)}</p><button class="user-btn" id="retryDetail" type="button">다시 시도</button>`;
    $('retryDetail').addEventListener('click', () => openDetail(id, action));
  }
}

function savedRow(show, actions) {
  const row = document.createElement('div'); row.className = 'show-option-card';
  const info = document.createElement('div'); info.className = 'show-option-info';
  info.innerHTML = `<h5><span class="media-badge">${escapeHtml(show.genre || CATEGORY_NAMES[show.category] || (show.kind === 'exhibition' ? '전시' : '행사'))}</span> ${escapeHtml(show.title)}</h5><p>${escapeHtml([show.venue, show.kind === 'course' && (show.duration ? `${show.duration}분` : '시간 미확인'), show.startDate && show.endDate ? `${show.startDate} ~ ${show.endDate}` : '', show.status].filter(Boolean).join(' · '))}</p>`;
  const box = document.createElement('div'); box.className = 'date-option-actions';
  for (const [label, handler, className] of actions) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', handler); box.append(button);
  }
  row.append(info, box); return row;
}
function renderFavorites() {
  const container = $('favoritesList'); if (!container) return;
  container.replaceChildren();
  const items = Object.values(favorites);
  if (!items.length) { container.append(emptyNote('찜한 행사가 없습니다. 행사 카드의 ♡를 눌러보세요.')); return; }
  for (const show of items) container.append(savedRow(show, [['정보 보기', () => openDetail(show.id)], ['찜 해제', () => toggleFavorite(show), 'date-remove']]));
}
on('favoritesButton', 'click', () => { renderFavorites(); $('favoritesModal').classList.add('active'); });
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => closeModal(button.dataset.close));
for (const overlay of document.querySelectorAll('.modal-overlay')) overlay.addEventListener('click', event => { if (event.target === overlay) closeModal(overlay.id); });
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.modal-overlay.active')].at(-1);
  if (open) closeModal(open.id);
});
// 카테고리 모달은 뒤로가기로 닫히도록 브라우저 기록을 하나 쌓는다.
function closeModal(id) {
  if (id === 'categoryModal' && history.state?.duckModal === 'category') { history.back(); return; }
  $(id)?.classList.remove('active');
}
window.addEventListener('popstate', () => {
  if ($('categoryModal')?.classList.contains('active') && history.state?.duckModal !== 'category') {
    $('categoryModal').classList.remove('active');
    $('showDetailModal').classList.remove('active');
    $('saveEventModal').classList.remove('active');
  }
});

// ---------- 홈: 카테고리 ----------
const upcomingParams = (category, page, pageSize) => new URLSearchParams({ category, upcoming: '1', page: String(page), pageSize: String(pageSize) });
async function loadCategoryCounts() {
  await Promise.all([...document.querySelectorAll('[data-category]')].map(async tile => {
    const label = tile.querySelector('[data-category-count]');
    try {
      const { total } = await getJson(`/api/events?${upcomingParams(tile.dataset.category, 1, 1)}`);
      label.textContent = total ? `진행·예정 ${total}건` : '준비 중';
      tile.classList.toggle('empty', !total);
    } catch { label.textContent = '준비 중'; tile.classList.add('empty'); }
  }));
}
function openCategory(category) {
  const modal = state.categoryModal;
  Object.assign(modal, { category, page: 0, events: [], hasMore: true, requestId: modal.requestId + 1 });
  $('categoryModalTitle').textContent = CATEGORY_NAMES[category];
  $('categoryModalNote').textContent = `관리자가 장소와 분류를 확인해 게시한 ${CATEGORY_NAMES[category]} 중 진행 중이거나 예정된 행사입니다. 날짜는 행사 기간 기준입니다.`;
  $('categoryModal').classList.add('active');
  if (history.state?.duckModal !== 'category') history.pushState({ duckModal: 'category' }, '', `#category-${category}`);
  loadCategoryPage();
}
async function loadCategoryPage() {
  const modal = state.categoryModal;
  const requestId = modal.requestId;
  modal.loading = true; renderCategoryModal();
  try {
    const data = await getJson(`/api/events?${upcomingParams(modal.category, modal.page + 1, 24)}`);
    if (requestId !== modal.requestId) return;
    modal.page++; modal.events.push(...data.events); modal.hasMore = data.hasMore; modal.error = '';
  } catch (error) { if (requestId === modal.requestId) { modal.error = error.message; modal.hasMore = false; } }
  if (requestId === modal.requestId) { modal.loading = false; renderCategoryModal(); }
}
function renderCategoryModal() {
  const modal = state.categoryModal; const list = $('categoryModalList'); if (!list) return;
  list.replaceChildren();
  for (const show of modal.events) list.append(makeCard(show));
  if (!modal.events.length) list.append(emptyNote(modal.loading ? '행사를 불러오는 중입니다.' : modal.error || `아직 게시된 ${CATEGORY_NAMES[modal.category] || ''} 일정이 없습니다. 확인된 행사가 등록되면 이곳에 표시됩니다.`));
  $('categoryModalMore').hidden = modal.loading || !modal.hasMore;
}
on('categoryBar', 'click', event => { const tile = event.target.closest('[data-category]'); if (tile) openCategory(tile.dataset.category); });
on('categoryModalMore', 'click', () => loadCategoryPage());

// ---------- 홈: 이번 달 공연 ----------
async function loadMonthlyShows() {
  const grid = $('monthlyShows'); if (!grid) return;
  const now = new Date();
  const today = todayKey();
  const monthStart = isoLocal(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = isoLocal(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  $('monthlyTitle').textContent = `${now.getMonth() + 1}월 공연`;
  grid.replaceChildren(emptyNote('이번 달 공연을 불러오는 중입니다.'));
  const [kopis, db] = await Promise.allSettled([
    getJson(`/api/shows?${new URLSearchParams({ from: monthStart, to: monthEnd })}`),
    getJson(`/api/events?${new URLSearchParams({ from: monthStart, to: monthEnd, upcoming: '1', pageSize: '50' })}`),
  ]);
  const shows = [
    ...(db.status === 'fulfilled' ? db.value.events.filter(show => PERFORMANCE_CATEGORIES.includes(show.category)) : []),
    ...(kopis.status === 'fulfilled' ? kopis.value.shows : []),
  ];
  // 이번 달에 기간이 걸치고, 오늘 이후 관람 가능 날짜가 남은 공연(종료 공연 제외). 회차 데이터가 없어 공연 기간 기준이다.
  const visible = dedupe(shows).filter(show => hasValidPeriod(show) && regionCode(show)
    && show.endDate >= dotted(today) && show.startDate <= dotted(monthEnd) && show.endDate >= dotted(monthStart));
  const nextViewable = show => (show.startDate > dotted(today) ? show.startDate : dotted(today));
  visible.sort((a, b) => nextViewable(a).localeCompare(nextViewable(b)) || Number(Boolean(b.posterUrl)) - Number(Boolean(a.posterUrl))
    || (a.source === 'database' ? -1 : 0) - (b.source === 'database' ? -1 : 0) || a.endDate.localeCompare(b.endDate));
  grid.replaceChildren();
  if (!visible.length) {
    grid.append(emptyNote(kopis.status === 'rejected' && db.status === 'rejected' ? '공연 정보를 잠시 불러오지 못했습니다. 잠시 후 새로고침해주세요.' : '이번 달에 남은 공연 일정이 없습니다.'));
    return;
  }
  for (const show of visible.slice(0, 6)) grid.append(makeCard(show));
}

// ---------- 홈: 내 달력 ----------
const dateKey = day => `${state.year}-${String(state.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
function renderCalendar() {
  const grid = $('calendarGrid'); if (!grid) return;
  $('monthDisplay').textContent = `${state.year}년 ${state.month}월`;
  grid.replaceChildren();
  for (const day of ['일', '월', '화', '수', '목', '금', '토']) { const el = document.createElement('div'); el.className = 'day-header'; el.textContent = day; grid.append(el); }
  const first = new Date(state.year, state.month - 1, 1).getDay();
  const last = new Date(state.year, state.month, 0).getDate();
  for (let i = 0; i < first; i++) { const el = document.createElement('div'); el.className = 'day-cell other-month'; grid.append(el); }
  for (let day = 1; day <= last; day++) {
    const key = dateKey(day);
    const list = savedFor(key);
    const cell = document.createElement('button'); cell.type = 'button'; cell.className = 'day-cell';
    if (key === todayKey()) cell.classList.add('today');
    if (state.selectedDate === key) cell.classList.add('selected');
    if (list.length) cell.classList.add('has-events');
    cell.setAttribute('aria-label', `${key}, 내 일정 ${list.length}개`);
    cell.innerHTML = `<span class="num">${day}</span>`;
    const chips = document.createElement('span'); chips.className = 'day-events'; chips.setAttribute('aria-hidden', 'true');
    const visibleLimit = PAGE === 'calendar' ? 4 : 2;
    for (const item of list.slice(0, visibleLimit)) { const chip = document.createElement('span'); chip.className = 'day-chip'; chip.textContent = item.title; chips.append(chip); }
    if (list.length > visibleLimit) { const more = document.createElement('span'); more.className = 'day-more'; more.textContent = `+${list.length - visibleLimit}`; chips.append(more); }
    cell.append(chips);
    cell.addEventListener('click', () => selectDate(key));
    grid.append(cell);
  }
  const trailing = (7 - ((first + last) % 7)) % 7;
  for (let i = 0; i < trailing; i++) { const el = document.createElement('div'); el.className = 'day-cell other-month'; grid.append(el); }
}
function selectDate(key) {
  state.selectedDate = key;
  renderCalendar(); renderDayPanel();
  if (window.matchMedia('(max-width: 900px)').matches) $('dayPanelTitle')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function openSavedDetail(show) {
  if (show.kind === 'course' && /^course:[a-z0-9-]+$/.test(show.id)) {
    location.assign('/courses/' + show.id.slice(7));
  } else openDetail(show.id);
}
function renderDayPanel() {
  const list = $('dayPanelList'); if (!list) return;
  list.replaceChildren();
  const key = state.selectedDate;
  $('dayPanelSearch').hidden = !key;
  if (!key) { $('dayPanelTitle').textContent = '날짜를 선택하세요'; list.append(emptyNote('달력의 날짜를 누르면 그날 담은 일정을 보고 관리할 수 있습니다.')); return; }
  $('dayPanelTitle').textContent = `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일 내 일정`;
  const items = savedFor(key);
  if (!items.length) list.append(emptyNote('이날 담은 일정이 없습니다. 아래에서 이날의 공연·전시를 찾아 담아보세요.'));
  for (const show of items) list.append(savedRow(show, [['정보 보기', () => openSavedDetail(show)], ['삭제', event => show.courseId ? removeCourseSchedule(key, show, event.currentTarget) : removeFromDate(key, show.id), 'date-remove']]));
}
function renderSavedSchedule() {
  const container = $('savedSchedule'); if (!container) return;
  container.replaceChildren();
  const items = [...new Set([...Object.keys(savedEvents), ...Object.keys(courseSchedule)])]
    .flatMap(date => savedFor(date).map(event => ({ date, ...event })))
    .filter(item => item.date >= todayKey())
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  if (!items.length) { container.append(emptyNote('아직 담은 일정이 없습니다. 행사 카드의 ‘달력에 담기’를 눌러보세요.')); return; }
  for (const item of items) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'saved-schedule-item';
    button.innerHTML = `<strong>${escapeHtml(`${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8))}일`)}</strong><span>${escapeHtml(item.title)}</span>`;
    button.addEventListener('click', () => { const [year, month] = item.date.split('-').map(Number); state.year = year; state.month = month; selectDate(item.date); });
    container.append(button);
  }
}
function shiftMonth(delta) {
  state.month += delta;
  if (state.month < 1) { state.month = 12; state.year--; }
  if (state.month > 12) { state.month = 1; state.year++; }
  renderCalendar();
}
on('prevMonth', 'click', () => shiftMonth(-1));
on('nextMonth', 'click', () => shiftMonth(1));
on('todayButton', 'click', () => { const now = new Date(); state.year = now.getFullYear(); state.month = now.getMonth() + 1; selectDate(todayKey()); });
on('dayPanelSearch', 'click', () => { if (state.selectedDate) openDateSearch(); });

// 선택한 날짜에 진행 중인 공연·전시 찾기(기존 날짜 모달)
function openDateSearch() { renderDateModal(); $('dateModal').classList.add('active'); loadDateEvents(true); }
async function loadDateEvents(reset = false) {
  const lookup = state.dateLookup;
  const key = state.selectedDate;
  if (!key || (lookup.loading && !reset)) return;
  const requestId = ++lookup.requestId;
  if (reset || lookup.key !== key) {
    lookup.key = key;
    lookup.pages = { performance: 0, exhibition: 0, database: 0 };
    lookup.events = { performance: [], exhibition: [], database: [] };
    lookup.hasMore = { performance: true, exhibition: true, database: true };
  }
  lookup.loading = true; lookup.error = ''; renderDateModal();
  const targets = ['performance', 'exhibition', 'database'].filter(type => lookup.hasMore[type]);
  const results = await Promise.allSettled(targets.map(type => {
    const path = type === 'performance' ? '/api/shows' : type === 'exhibition' ? '/api/exhibitions' : '/api/events';
    return getJson(`${path}?${new URLSearchParams({ date: key, page: String(lookup.pages[type] + 1) })}`);
  }));
  if (requestId !== lookup.requestId || key !== state.selectedDate) return;
  const errors = [];
  results.forEach((result, index) => {
    const type = targets[index];
    if (result.status === 'rejected') { if (type !== 'database') errors.push(type === 'performance' ? '공연' : '전시'); lookup.hasMore[type] = false; return; }
    lookup.pages[type]++;
    lookup.events[type].push(...(type === 'performance' ? result.value.shows : type === 'exhibition' ? result.value.exhibitions : result.value.events));
    lookup.hasMore[type] = result.value.hasMore;
  });
  lookup.error = errors.length ? `${errors.join('·')} 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.` : '';
  lookup.loading = false;
  renderDateModal();
}
function renderDateModal() {
  const key = state.selectedDate; if (!key || !$('dateModal')) return;
  $('modalDateTitle').textContent = `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일 공연·전시 찾기`;
  const list = $('modalShowList'); list.replaceChildren();
  const caveat = document.createElement('p'); caveat.className = 'calendar-note'; caveat.textContent = '행사 기간에 이 날짜가 포함된 공연·전시입니다. 실제 운영일과 회차는 상세 정보에서 확인하세요.'; list.append(caveat);
  const lookup = state.dateLookup;
  const selected = savedFor(key);
  const candidates = lookup.key === key ? dedupe([...lookup.events.database, ...lookup.events.performance, ...lookup.events.exhibition])
    .filter(show => occursOn(show, key) && regionCode(show) && !selected.some(item => canonicalKey(item) === canonicalKey(show))) : [];
  if (lookup.loading) list.append(emptyNote('이날의 공연·전시를 찾는 중입니다.'));
  if (lookup.error) {
    const p = emptyNote(lookup.error); p.classList.add('error'); list.append(p);
    const retry = document.createElement('button'); retry.className = 'user-btn'; retry.type = 'button'; retry.textContent = '다시 시도';
    retry.addEventListener('click', () => loadDateEvents(true)); list.append(retry);
  }
  if (!candidates.length && !lookup.loading) list.append(emptyNote(lookup.error ? '표시 가능한 결과가 없습니다.' : '이 날짜에 표시할 공연·전시가 없습니다.'));
  for (const show of candidates) list.append(savedRow(show, [['정보 보기', () => openDetail(show.id)], ['이날 담기', () => { if (!addToDate(show, key)) return; refreshAll(); renderDateModal(); notify('내 달력에 담았습니다.'); }, 'date-add']]));
  if (!lookup.loading && Object.values(lookup.hasMore).some(Boolean)) {
    const more = document.createElement('button'); more.className = 'user-btn'; more.type = 'button'; more.textContent = '이날의 공연·전시 더 보기';
    more.addEventListener('click', () => loadDateEvents(false)); list.append(more);
  }
}

// ---------- 탐색 페이지 ----------
function presetRange(preset, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = today.getDay();
  if (preset === 'weekend') { const from = dow === 0 ? today : addDays(today, 6 - dow); return { from: isoLocal(from), to: isoLocal(dow === 0 ? today : addDays(from, 1)) }; }
  if (preset === 'week') return { from: isoLocal(today), to: isoLocal(addDays(today, dow === 0 ? 0 : 7 - dow)) };
  const offset = preset === 'next-month' ? 1 : 0;
  return { from: isoLocal(new Date(today.getFullYear(), today.getMonth() + offset, 1)), to: isoLocal(new Date(today.getFullYear(), today.getMonth() + offset + 1, 0)) };
}
state.range = { preset: 'month', ...presetRange('month') };
function rangeLabel() {
  const { preset, from, to } = state.range;
  const span = from === to ? shortDate(from) : `${shortDate(from)}~${shortDate(to)}`;
  if (preset === 'month' || preset === 'next-month') return `${from.slice(0, 4)}년 ${Number(from.slice(5, 7))}월`;
  return `${({ weekend: '이번 주말', week: '이번 주' })[preset] || '선택 기간'}(${span})`;
}
const typeSources = type => type === 'exhibition' ? ['exhibition'] : type === 'performance' ? ['performance', 'database'] : type === 'all' ? ['performance', 'exhibition', 'database'] : ['database'];
const selectedRegionCode = () => ({ seoul: '1100000000', gyeonggi: '4100000000', incheon: '2800000000' })[state.region];
const matchesExplore = show =>
  (state.type === 'all' || (state.type === 'exhibition' ? show.kind === 'exhibition' : state.type === 'performance' ? show.kind === 'performance' : show.category === state.type)) &&
  (state.region === 'all' || regionCode(show) === selectedRegionCode()) &&
  (!state.cityCode || show.cityCode === state.cityCode) && (!state.districtCode || show.districtCode === state.districtCode) &&
  (!state.genre || show.genre === state.genre) &&
  (!state.query || [show.title, show.venue, show.area, show.genre].some(value => String(value || '').toLocaleLowerCase('ko').includes(state.query)));
function exploreEvents() {
  // 기간에 오늘이 포함되면 이미 끝난 행사는 숨긴다(과거 기간을 직접 고른 경우는 그대로 보여준다).
  const today = dotted(todayKey());
  const hideEnded = state.range.to >= todayKey();
  const list = dedupe([...state.events.database, ...state.events.performance, ...state.events.exhibition])
    .filter(show => regionCode(show) && matchesExplore(show) && (!hideEnded || !show.endDate || show.endDate >= today));
  const by = { start: (a, b) => (a.startDate || '').localeCompare(b.startDate || ''), end: (a, b) => (a.endDate || '9').localeCompare(b.endDate || '9'), title: (a, b) => a.title.localeCompare(b.title, 'ko') }[state.sort];
  return list.sort((a, b) => by(a, b) || (a.source === 'database' ? -1 : b.source === 'database' ? 1 : 0));
}
async function loadEvents(reset = true) {
  if (PAGE !== 'explore' || (state.loading && !reset)) return;
  const requestId = ++state.requestId;
  state.loading = true;
  if (reset) {
    state.pages = { performance: 0, exhibition: 0, database: 0 };
    state.events = { performance: [], exhibition: [], database: [] };
    const sources = typeSources(state.type);
    const precise = Boolean(state.cityCode || state.districtCode);
    // 외부 API는 시·군·구 코드가 없어 정밀 지역 선택 시 게시 행사(DB)만 조회한다.
    state.hasMore = { performance: sources.includes('performance') && !precise, exhibition: sources.includes('exhibition') && !precise, database: sources.includes('database') };
    syncExploreUrl(); renderExplore();
  }
  $('loadMore').hidden = true;
  showStatus(`${rangeLabel()} 정보를 불러오는 중입니다.`);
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
        if (CATEGORY_NAMES[state.type] && state.type !== 'performance') params.set('category', state.type);
        if (state.genre) params.set('genre', state.genre);
      }
      return getJson(`${path}?${params}`);
    }));
    if (requestId !== state.requestId) return;
    const errors = [];
    results.forEach((result, index) => {
      const type = targets[index];
      if (result.status === 'rejected') { errors.push(type === 'database' ? '공개 행사' : type === 'performance' ? '공연' : '전시'); state.hasMore[type] = false; return; }
      const data = result.value;
      state.pages[type]++;
      state.events[type].push(...(type === 'performance' ? data.shows : type === 'exhibition' ? data.exhibitions : data.events));
      state.hasMore[type] = data.hasMore;
    });
    showStatus(errors.length ? `${errors.join('·')} 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.` : '', Boolean(errors.length));
  } finally {
    if (requestId === state.requestId) { state.loading = false; renderExplore(); }
  }
}
function renderExplore() {
  const track = $('perfScrollTrack'); if (!track) return;
  for (const tab of document.querySelectorAll('[data-type]')) { const active = tab.dataset.type === state.type; tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active)); }
  // 모바일에서 가로로 넘치는 탭 줄이 선택된 탭을 보여주도록 스크롤한다(페이지 세로 위치는 그대로).
  const tabs = $('typeTabs'); const activeTab = tabs?.querySelector('.active');
  if (tabs && activeTab) {
    const box = tabs.getBoundingClientRect(); const tab = activeTab.getBoundingClientRect();
    if (tab.left < box.left || tab.right > box.right) tabs.scrollLeft += tab.left - box.left - 16;
  }
  $('genreFilterLabel').hidden = !['all', 'performance'].includes(state.type);
  $('eventListTitle').textContent = TYPE_NAMES[state.type];
  const shows = exploreEvents();
  const regionButtons = document.querySelectorAll('#regionFilter [data-event-region]');
  for (const button of regionButtons) button.setAttribute('aria-pressed', String(button.dataset.eventRegion === state.region));
  const selectedRegion = Array.from(regionButtons).find(button => button.dataset.eventRegion === state.region);
  const regionNames = [selectedRegion?.textContent, state.cityCode && $('cityFilter').selectedOptions[0]?.textContent,
    state.districtCode && $('districtFilter').selectedOptions[0]?.textContent].filter(Boolean).join(' ');
  let summary = `${rangeLabel()} · ${regionNames} ${shows.length}건`;
  if (state.query) summary += ` · “${state.query}” 검색 결과`;
  $('resultSummary').textContent = summary;
  track.replaceChildren();
  if (!shows.length) {
    track.append(emptyNote(state.loading ? '행사 정보를 불러오는 중입니다.'
      : CATEGORY_NAMES[state.type] && state.type !== 'performance' ? `${TYPE_NAMES[state.type]}: 선택한 기간·지역에 게시된 일정이 없습니다. 기간을 ‘다음 달’이나 ‘직접 선택’으로 바꿔보세요.`
        : state.query ? '검색 결과가 없습니다. 다른 이름이나 장소로 검색해보세요.' : '조건에 맞는 행사가 없습니다.'));
  }
  for (const show of shows.slice(0, state.visibleCount)) track.append(makeCard(show));
  $('clearFilters').hidden = state.type === 'all' && !state.query && state.region === 'all' && !state.genre && state.range.preset === 'month' && state.sort === 'start';
  $('loadMore').hidden = state.loading || (state.visibleCount >= shows.length && !Object.values(state.hasMore).some(Boolean));
}
function syncExploreUrl() {
  const params = new URLSearchParams();
  if (state.type !== 'all') params.set('type', state.type);
  if (state.query) params.set('q', state.query);
  if (state.range.preset !== 'month') params.set('period', state.range.preset);
  if (state.range.preset === 'custom') { params.set('from', state.range.from); params.set('to', state.range.to); }
  if (state.region !== 'all') params.set('region', state.region);
  if (state.cityCode) params.set('cityCode', state.cityCode);
  if (state.districtCode) params.set('districtCode', state.districtCode);
  if (state.sort !== 'start') params.set('sort', state.sort);
  const query = params.toString();
  history.replaceState(history.state, '', `/explore${query ? `?${query}` : ''}`);
}
function readExploreUrl() {
  const params = new URLSearchParams(location.search);
  if (TYPE_NAMES[params.get('type')]) state.type = params.get('type');
  const q = (params.get('q') || '').trim().slice(0, 80);
  if (q) { state.query = q.toLocaleLowerCase('ko'); $('searchInput').value = q; }
  const period = params.get('period');
  const from = params.get('from'); const to = params.get('to');
  if (period === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(from || '') && /^\d{4}-\d{2}-\d{2}$/.test(to || '') && from <= to
    && (new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000 < MAX_RANGE_DAYS) state.range = { preset: 'custom', from, to };
  else if (['weekend', 'week', 'next-month'].includes(period)) state.range = { preset: period, ...presetRange(period) };
  if (['seoul', 'gyeonggi', 'incheon'].includes(params.get('region'))) state.region = params.get('region');
  if (state.region === 'gyeonggi' && /^\d{10}$/.test(params.get('cityCode'))) state.cityCode = params.get('cityCode');
  if (state.region !== 'all' && /^\d{10}$/.test(params.get('districtCode'))) state.districtCode = params.get('districtCode');
  if (['start', 'end', 'title'].includes(params.get('sort'))) state.sort = params.get('sort');
  $('periodFilter').value = state.range.preset; $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to;
  $('periodFromLabel').hidden = $('periodToLabel').hidden = state.range.preset !== 'custom';
  $('sortFilter').value = state.sort;
}
function updateRegionSelectors() {
  if (!$('cityFilter')) return;
  const province = ({ seoul: '서울특별시', gyeonggi: '경기도', incheon: '인천광역시' })[state.region];
  const rows = state.regions.filter(item => item.sido === province && item.name);
  $('cityFilterLabel').hidden = state.region !== 'gyeonggi';
  $('districtFilterLabel').hidden = state.region === 'all';
  $('cityFilter').replaceChildren(new Option('전체', ''));
  $('districtFilter').replaceChildren(new Option('전체', ''));
  if (state.region === 'gyeonggi') {
    const cities = rows.filter(item => /(?:시|군)$/.test(item.name));
    for (const city of cities) $('cityFilter').add(new Option(city.name, city.code));
    $('cityFilter').value = state.cityCode;
    const selected = cities.find(item => item.code === state.cityCode);
    if (selected) for (const item of rows.filter(row => row.name.startsWith(selected.name) && row.name !== selected.name)) $('districtFilter').add(new Option(item.name.slice(selected.name.length), item.code));
    else $('districtFilterLabel').hidden = true;
  } else if (province) for (const item of rows) $('districtFilter').add(new Option(item.name, item.code));
  $('districtFilter').value = state.districtCode;
}
async function loadRegionOptions() {
  try { state.regions = (await getJson('/api/regions')).regions || []; updateRegionSelectors(); renderExplore(); } catch { state.regions = []; }
}
function applyRange(preset, custom) {
  state.range = { preset, ...(preset === 'custom' ? custom : presetRange(preset)) };
  $('periodFromLabel').hidden = $('periodToLabel').hidden = preset !== 'custom';
  $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to;
  state.visibleCount = 12; loadEvents();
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
if (PAGE === 'explore') {
  on('typeTabs', 'click', event => {
    const tab = event.target.closest('[data-type]'); if (!tab) return;
    state.type = tab.dataset.type; state.visibleCount = 12;
    if (!['all', 'performance'].includes(state.type)) { state.genre = ''; $('genreFilter').value = ''; }
    loadEvents();
  });
  on('periodFilter', 'change', event => {
    if (event.target.value === 'custom') { $('periodFromLabel').hidden = $('periodToLabel').hidden = false; $('periodFrom').value = state.range.from; $('periodTo').value = state.range.to; customRangeChanged(); return; }
    applyRange(event.target.value);
  });
  on('periodFrom', 'change', customRangeChanged);
  on('periodTo', 'change', customRangeChanged);
  on('searchForm', 'submit', event => { event.preventDefault(); state.query = $('searchInput').value.trim().toLocaleLowerCase('ko'); state.visibleCount = 12; loadEvents(); });
  on('searchInput', 'search', () => { if (!$('searchInput').value) { state.query = ''; loadEvents(); } });
  on('regionFilter', 'click', event => {
    const button = event.target.closest('[data-event-region]');
    if (!button || button.dataset.eventRegion === state.region) return;
    Object.assign(state, { region: button.dataset.eventRegion, cityCode: '', districtCode: '', visibleCount: 12 });
    updateRegionSelectors(); loadEvents();
  });
  on('cityFilter', 'change', event => { state.cityCode = event.target.value; state.districtCode = ''; state.visibleCount = 12; updateRegionSelectors(); loadEvents(); });
  on('districtFilter', 'change', event => { state.districtCode = event.target.value; state.visibleCount = 12; loadEvents(); });
  on('genreFilter', 'change', event => { state.genre = event.target.value; state.visibleCount = 12; loadEvents(); });
  on('sortFilter', 'change', event => { state.sort = event.target.value; syncExploreUrl(); renderExplore(); });
  on('loadMore', 'click', () => { if (state.visibleCount < exploreEvents().length) { state.visibleCount += 12; renderExplore(); } else loadEvents(false); });
  on('retryShows', 'click', () => loadEvents());
  on('clearFilters', 'click', () => {
    Object.assign(state, { type: 'all', query: '', region: 'all', cityCode: '', districtCode: '', genre: '', sort: 'start', visibleCount: 12 });
    state.range = { preset: 'month', ...presetRange('month') };
    $('searchInput').value = ''; $('genreFilter').value = ''; $('sortFilter').value = 'start'; $('periodFilter').value = 'month';
    $('periodFromLabel').hidden = $('periodToLabel').hidden = true; updateRegionSelectors(); loadEvents();
  });
}
if (PAGE === 'home') on('retryShows', 'click', () => { loadMonthlyShows(); loadCategoryCounts(); });

// ---------- 공통 갱신·로그인 복귀·딥링크 ----------
function refreshAll() {
  if ($('favoriteCount')) { const count = Object.keys(favorites).length; $('favoriteCount').textContent = count; $('favoriteCount').hidden = !count; }
  if (PAGE === 'home' || PAGE === 'calendar') { renderCalendar(); renderDayPanel(); renderSavedSchedule(); }
  if (PAGE === 'explore') renderExplore();
  if ($('categoryModal')?.classList.contains('active')) renderCategoryModal();
  if ($('favoritesModal')?.classList.contains('active')) renderFavorites();
  if ($('dateModal')?.classList.contains('active')) renderDateModal();
}
const OAUTH_VIEW_KEY = 'duck-calendar:oauth-view:v1';
window.addEventListener('duck-before-oauth', () => {
  const modal = ['favoritesModal', 'dateModal', 'categoryModal'].find(id => $(id)?.classList.contains('active'));
  try {
    sessionStorage.setItem(OAUTH_VIEW_KEY, JSON.stringify({ at: Date.now(), page: PAGE, year: state.year, month: state.month, selectedDate: state.selectedDate,
      category: state.categoryModal.category, modal }));
  } catch { /* 저장 공간이 없어도 로그인은 진행한다 */ }
});
function restoreOAuthView() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(OAUTH_VIEW_KEY));
    sessionStorage.removeItem(OAUTH_VIEW_KEY);
    if (!saved || !Number.isFinite(saved.at) || Date.now() - saved.at > 15 * 60 * 1000 || saved.at > Date.now()) return;
    if (Number.isInteger(saved.year) && saved.year >= 1900 && saved.year <= 9999) state.year = saved.year;
    if (Number.isInteger(saved.month) && saved.month >= 1 && saved.month <= 12) state.month = saved.month;
    if (/^\d{4}-\d{2}-\d{2}$/.test(saved.selectedDate || '')) state.selectedDate = saved.selectedDate;
    if (PAGE !== 'home' && PAGE !== 'calendar') return;
    if (saved.modal === 'favoritesModal') { renderFavorites(); $('favoritesModal').classList.add('active'); }
    else if (saved.modal === 'dateModal' && state.selectedDate) openDateSearch();
    else if (saved.modal === 'categoryModal' && CATEGORY_NAMES[saved.category]) openCategory(saved.category);
    else if (saved.modal === 'calendarModal') $('calendar')?.scrollIntoView();
  } catch { /* 브라우저 저장소를 쓸 수 없어도 화면은 동작한다 */ }
}
// 서버 렌더링 상세 페이지의 ‘내 달력에 담기·찜하기’: /?detail=<id>&action=save|favorite
function openLinkedDetail() {
  const params = new URLSearchParams(location.search);
  const id = params.get('detail') || '';
  if (!DB_ID.test(id) && !/^PF\d{6,}$/.test(id) && !/^culture:\d{1,12}$/.test(id)) return;
  const action = ['save', 'favorite'].includes(params.get('action')) ? params.get('action') : '';
  history.replaceState(null, '', location.pathname + location.hash);
  openDetail(id, action);
}


restoreOAuthView();
if (PAGE === 'calendar') {
  const date = new URLSearchParams(location.search).get('date');
  if (/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date) {
    [state.year, state.month] = date.split('-').map(Number);
    state.selectedDate = date;
  } else if (!state.selectedDate) state.selectedDate = todayKey();
}
window.addEventListener('storage', event => {
  if (event.key !== activeSavedKey && event.key !== null) return;
  savedEvents = daylogCalendar.read(activeSavedKey);
  refreshAll();
});
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  savedEvents = daylogCalendar.read(activeSavedKey);
  refreshAll();
});
if (PAGE === 'explore') { readExploreUrl(); loadRegionOptions(); loadEvents(); }
if (PAGE === 'home') {
  if (/^#category-/.test(location.hash)) history.replaceState(null, '', '/');
  loadCategoryCounts(); loadMonthlyShows();
}
refreshAll();
openLinkedDetail();
