import { request } from '../daylog/api.js';
import { dial, escape, icon } from './art.js';
import { mountCalendar } from './calendar.js';
import { mountEvent, mountEvents, mountWeeklyEvents } from './events.js';
import { mountEditor } from './editor.js';
import { dateLabel, durationLabel, durationOf, matchesWeeknight, samples, themeFor, themes, validDate, visibilityLabels } from './model.js';
import { mountPencilPickers } from './pickers.js';
import { mountPlayer } from './player.js';

const root = document.querySelector('#wonharu');
// 운영자 추천 코스(서버가 페이지에 넣어 줌)와 샘플 하루. hidden 샘플은 주소로만 열린다.
const courses = (() => { try { return JSON.parse(document.querySelector('#wonharu-courses')?.textContent || '[]'); } catch { return []; } })();
const builtins = [...courses, ...samples];
const listed = builtins.filter(day => !day.hidden);
const { screen, id } = root.dataset;
const api = (path, options) => request('/wonharu' + path, options);
const login = (returnTo = location.pathname + location.search) => '/login?next=' + encodeURIComponent(returnTo);
const localKey = 'wonharu:guest-reactions:v1';
const key = (id, kind) => kind + ':' + id;
let accountReactions = new Set(), player, toastTimer, authEpoch = 0;
const access = () => window.daylogAuth?.token();

function message(text) {
  const toast = document.querySelector('#toast');
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
}
function guestReactions() {
  try {
    const data = JSON.parse(localStorage.getItem(localKey));
    return new Set(Array.isArray(data) ? data.filter(item => typeof item === 'string') : []);
  } catch { return new Set(); }
}
function hasReaction(id, kind) {
  return (access() ? accountReactions : guestReactions()).has(key(id, kind));
}
async function react(id, kind) {
  const reaction = key(id, kind);
  const token = access();
  const active = !hasReaction(id, kind);
  try {
    if (token) {
      await api('/days/' + id + '/reaction', { method: 'PUT', access: token, body: { kind, active } });
      if (access() !== token) return;
      if (active) accountReactions.add(reaction); else accountReactions.delete(reaction);
    } else {
      const items = guestReactions();
      if (active) items.add(reaction); else items.delete(reaction);
      localStorage.setItem(localKey, JSON.stringify([...items]));
    }
    if (kind === 'bookmark') message(active ? token ? '내 계정의 보관함에 저장했어요.' : '이 브라우저에 저장돼요.' : '보관함에서 꺼냈어요.');
  } catch (error) { message(error.message || '저장 상태를 바꾸지 못했어요.'); }
}

const shareBox = document.querySelector('#share-box');
const shareAddress = shareBox.querySelector('[data-share-address]');
function share(day) {
  shareAddress.value = new URL('/day/' + day.id, location.origin).href;
  shareBox.showModal();
  shareAddress.select();
}
shareBox.querySelector('[data-copy]').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareAddress.value);
    shareBox.close();
    message('공유 링크를 복사했어요.');
  } catch {
    shareAddress.select();
    shareBox.querySelector('[data-copy]').textContent = '선택한 링크를 복사해주세요';
  }
});
shareBox.addEventListener('close', () => { shareBox.querySelector('[data-copy]').textContent = '링크 복사'; });

const actions = { hasReaction, react, share, access };
function show(host, day) {
  player?.destroy();
  player = mountPlayer(host, day, actions, { detailed: screen === 'day' });
  if (screen === 'day' && new URLSearchParams(location.search).get('play') === '1') player.play();
}

function card(day, editable = false) {
  const href = '/day/' + encodeURIComponent(day.id);
  const duration = durationLabel(durationOf(day.stops));
  const label = [themeFor(day.category).label, dateLabel(day.date), day.location, duration, day.official ? '원하루 추천' : day.sample ? '샘플' : '', editable ? visibilityLabels[day.visibility] : ''].filter(Boolean).join(' · ');
  const thumbnail = day.cover ? `<img class="card-cover" loading="lazy" src="${escape(day.cover.url)}" alt="">`
    : dial(day.stops, { compact: true, category: day.category, range: day.range });
  const link = `<a class="day-card${day.cover ? ' with-cover' : ''}" href="${href}">${thumbnail}
    <div><h3>${escape(day.title)}</h3>${day.introduction ? `<p class="card-introduction">${escape(day.introduction)}</p>` : ''}
    <small>${escape(label)}</small>${day.interestCount ? `<small class="card-interest">${icon('heart', 14)} ${day.interestCount}명이 관심을 보였어요</small>` : ''}</div>${icon('right', 19)}</a>`;
  return editable
    ? `<article class="own-card">${link}<a class="edit-day" href="/draw?edit=${encodeURIComponent(day.id)}">${icon('pencil', 16)} 일정 편집</a></article>`
    : link;
}
const sample = id => builtins.find(day => day.id === id);

function home() {
  root.querySelector('[data-home-content]').innerHTML = `<nav class="home-quick" aria-label="빠른 탐색">
  <button type="button" class="pill" data-preset="seongsu" aria-pressed="false">${icon('pin', 17)} 성수 반나절</button>
  <button type="button" class="pill" data-preset="indoor" aria-pressed="false">${icon('heart', 17)} 실내 데이트</button>
  <a class="pill" href="/seoul-events?weekend=1&amp;category=exhibition">${icon('calendar', 17)} 이번 주말 전시</a>
  </nav>
  <section class="workspace home-recommend" id="recommended-days" aria-labelledby="recommended-title" tabindex="-1">
  <header class="home-recommend-head"><h2 id="recommended-title">추천 하루</h2>
  <button type="button" class="pill home-filter-toggle" aria-expanded="false" aria-controls="home-filter-panel">필터</button></header>
  <div class="home-filter-state" data-active="false"><p data-filter-summary aria-live="polite"></p>
  <button type="button" class="text-button" data-reset-feed hidden>조건 지우기</button></div>
  <div class="feed-tools" id="home-filter-panel" data-expanded="false"><div class="filters" aria-label="하루 분류"></div>
  <form class="day-search" role="search"><label class="sr-only" for="day-query">하루 제목 검색</label>
  <input type="search" name="q" id="day-query" maxlength="72" placeholder="하루 제목 검색">
  <label class="sr-only" for="day-region">지역</label><input type="search" name="region" id="day-region" maxlength="80" placeholder="지역 (예: 성수)">
  <label class="sr-only" for="day-duration">전체 소요 시간</label><select id="day-duration" name="duration"><option value="">소요 시간 전체</option><option value="120">2시간 이내</option><option value="240">4시간 이내</option><option value="360">6시간 이내</option></select>
  <label class="feed-evening"><input type="checkbox" name="evening"> 평일 저녁</label>
  <button type="submit" class="pill">검색</button></form></div><div data-feature></div><p class="feed-note" role="status" hidden></p></section>
  <section class="more" aria-labelledby="popular-title" data-popular-section hidden><h2 id="popular-title">인기 많은 하루</h2><div class="day-grid" data-popular></div></section>
  <section class="more" data-more="official" hidden><h2>원하루가 고른 서울 코스</h2><div class="day-grid"></div></section>
  <section class="more" data-more="sample" hidden><h2>체험용 예시</h2><div class="day-grid"></div></section>
  <section class="more" data-more="public" hidden><h2>사람들이 공유한 하루</h2><div class="day-grid"></div></section>
  <div data-weekly></div>`;
  const filterList = root.querySelector('.filters');
  const feature = root.querySelector('[data-feature]');
  const more = root.querySelectorAll('[data-more]');
  const popular = root.querySelector('[data-popular]');
  api('/popular', { access: null }).then(days => {
    if (!days.length) return;
    popular.innerHTML = days.map(day => card(day)).join('');
    root.querySelector('[data-popular-section]').hidden = false;
  }).catch(() => { /* The recommendation feed remains available on its own. */ });
  mountWeeklyEvents(root.querySelector('[data-weekly]'), { api });
  const notice = root.querySelector('.feed-note');
  const filters = { all: '추천', ...Object.fromEntries(Object.entries(themes).map(([key, theme]) => [key, theme.filter])) };
  const feeds = new Map();
  const searchForm = root.querySelector('.day-search');
  const recommendation = root.querySelector('#recommended-days');
  const filterToggle = root.querySelector('.home-filter-toggle');
  const filterPanel = root.querySelector('#home-filter-panel');
  const filterSummary = root.querySelector('[data-filter-summary]');
  const reset = root.querySelector('[data-reset-feed]');
  const quick = root.querySelector('.home-quick');
  let filter = 'all', search = '', region = '', maxMinutes = '', evening = false, indoor = false, fetchId = 0;
  const feedKey = (theme = filter) => JSON.stringify([theme, search, region, maxMinutes, evening, indoor]);
  const readFilters = () => {
    search = searchForm.elements.q.value.trim();
    region = searchForm.elements.region.value.trim();
    maxMinutes = searchForm.elements.duration.value;
    evening = searchForm.elements.evening.checked;
  };
  filterList.innerHTML = Object.entries(filters).map(([id, label]) => `<button class="pill" type="button" data-filter="${id}">${label}</button>`).join('');

  function render(keepFeatured = false) {
    for (const button of filterList.children) button.setAttribute('aria-pressed', button.dataset.filter === filter);
    const labels = [search ? `제목 “${search}”` : '', region, indoor ? '실내 데이트' : filter === 'all' ? '' : filters[filter],
      maxMinutes ? durationLabel(Number(maxMinutes)) + ' 이내' : '', evening ? '평일 저녁' : ''].filter(Boolean);
    filterSummary.textContent = labels.join(' · ');
    filterSummary.parentElement.dataset.active = String(labels.length > 0);
    reset.hidden = !labels.length;
    quick.querySelector('[data-preset="seongsu"]').setAttribute('aria-pressed', String(!indoor && !evening && !search && filter === 'all' && region === '성수' && maxMinutes === '360'));
    quick.querySelector('[data-preset="indoor"]').setAttribute('aria-pressed', String(indoor));
    const known = feeds.get(feedKey());
    const fallback = feeds.get(feedKey('all')) || [];
    const publicDays = (known || fallback).filter(day => (filter === 'all' || filter === day.category)
      && (!evening || matchesWeeknight(day.stops, day.date)));
    const publicTitles = new Set(publicDays.map(day => day.title));
    const examples = listed.filter(day => (!indoor || day.indoor === true) && (filter === 'all' || filter === day.category) && !publicTitles.has(day.title)
      && (!search || day.title.toLocaleLowerCase('ko').includes(search.toLocaleLowerCase('ko')))
      && (!region || day.location?.toLocaleLowerCase('ko').includes(region.toLocaleLowerCase('ko')))
      && (!maxMinutes || durationOf(day.stops) <= Number(maxMinutes)) && (!evening || matchesWeeknight(day.stops, day.date)));
    const narrowed = labels.length > 0;
    const days = narrowed ? [...publicDays, ...examples] : [...examples, ...publicDays];
    if (days.length) {
      if (!keepFeatured || feature.dataset.dayId !== days[0].id) {
        show(feature, days[0]);
        feature.dataset.dayId = days[0].id;
      }
    } else {
      player?.destroy();
      player = null;
      delete feature.dataset.dayId;
      feature.innerHTML = `<p class="home-feed-message">${known ? (narrowed ? '찾은 하루가 없어요' : '아직 공개된 하루가 없어요') : '하루를 둘러보고 있어요…'}</p>`;
    }
    if (!days.length && narrowed && known) {
      feature.insertAdjacentHTML('beforeend', `<p class="feed-empty-help">지역이나 제목을 짧게 입력하거나, 테마와 소요 시간 조건을 풀어보세요.</p>`);
    }
    for (const section of more) {
      const entries = days.slice(1).filter(day => (day.official ? 'official' : day.sample ? 'sample' : 'public') === section.dataset.more);
      section.hidden = !entries.length;
      section.querySelector('.day-grid').innerHTML = entries.map(day => card(day)).join('');
    }
  }
  async function loadFeed() {
    const cacheKey = feedKey();
    const query = new URLSearchParams();
    if (filter !== 'all') query.set('theme', filter);
    if (search) query.set('q', search);
    if (region) query.set('region', region);
    if (maxMinutes) query.set('maxMinutes', maxMinutes);
    if (evening) query.set('evening', '1');
    const epoch = ++fetchId;
    notice.hidden = true;
    if (indoor) {
      feeds.set(cacheKey, []);
      render(true);
      return;
    }
    render(true);
    try {
      feeds.set(cacheKey, await api('/feed?' + query, { access: null }));
      if (epoch === fetchId) render(true);
    } catch {
      if (epoch !== fetchId) return;
      if (!feature.querySelector('.feature')) feature.querySelector('.home-feed-message').textContent = '공개된 하루를 불러오지 못했어요';
      notice.textContent = '공개 기록에 연결하지 못했어요.';
      notice.hidden = false;
    }
  }

  filterList.addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button || (button.dataset.filter === filter && !indoor)) return;
    filter = button.dataset.filter;
    indoor = false;
    readFilters();
    void loadFeed();
  });
  filterToggle.addEventListener('click', () => {
    const expanded = filterPanel.dataset.expanded !== 'true';
    filterPanel.dataset.expanded = String(expanded);
    filterToggle.setAttribute('aria-expanded', String(expanded));
  });
  quick.addEventListener('click', event => {
    const button = event.target.closest('[data-preset]');
    if (!button) return;
    searchForm.reset();
    indoor = button.dataset.preset === 'indoor';
    filter = indoor ? 'date' : 'all';
    if (!indoor) {
      searchForm.elements.region.value = '성수';
      searchForm.elements.duration.value = '360';
    }
    readFilters();
    void loadFeed();
    recommendation.focus();
  });
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    readFilters();
    void loadFeed();
  });
  searchForm.addEventListener('change', event => {
    if (!['duration', 'evening'].includes(event.target.name)) return;
    readFilters();
    void loadFeed();
  });
  searchForm.addEventListener('input', event => {
    if (event.target.type !== 'search' || event.target.value || (event.target.name === 'q' ? !search : !region)) return;
    readFilters();
    void loadFeed();
  });
  reset.addEventListener('click', () => {
    searchForm.reset();
    filter = 'all';
    indoor = false;
    readFilters();
    void loadFeed();
    recommendation.focus({ preventScroll: true });
  });
  void loadFeed();
}

function library() {
  root.innerHTML = `<article class="library-pane"><h1>보관함</h1>
  <div class="library-links"><a class="crayon" href="/draw">${icon('pencil', 20)} 하루 그리기</a>
  <a data-library-login href="${escape(login())}">로그인</a><a data-library-account href="/settings" hidden>내 정보</a></div>
  <div class="bookmark-transfer" data-bookmark-transfer hidden>
    <p data-transfer-count></p><button type="button" class="pill" data-transfer-bookmarks>계정으로 가져오기</button>
    <p role="status" data-transfer-status></p>
  </div>
  <p data-library-status role="status">보관함을 열고 있어요…</p>
  <section data-own-section hidden><h2>내 일정</h2><div class="day-grid" data-own></div></section>
  <section><h2>저장한 하루</h2><p data-library-storage></p><div class="day-grid" data-saved></div></section>
</article>`;
  const status = root.querySelector('[data-library-status]');
  const loginLink = root.querySelector('[data-library-login]');
  const transfer = root.querySelector('[data-bookmark-transfer]');
  const transferButton = transfer.querySelector('[data-transfer-bookmarks]');
  const transferStatus = transfer.querySelector('[data-transfer-status]');
  const guestBookmarks = () => [...guestReactions()].filter(value => value.startsWith('bookmark:'));
  const own = root.querySelector('[data-own]');
  const saved = root.querySelector('[data-saved]');
  function list(node, days, empty) { node.innerHTML = days.length ? days.map(day => card(day, node === own)).join('') : `<p>${empty}</p>`; }

  let load = 0, importing = false;
  function syncTransfer(token) {
    const count = guestBookmarks().length;
    transfer.hidden = !token || (!count && !transferStatus.textContent);
    transferButton.hidden = !count;
    transferButton.disabled = importing;
    transfer.querySelector('[data-transfer-count]').textContent = count ? `이 브라우저에서 찜한 하루 ${count}개를 계정 보관함으로 가져올 수 있어요.` : '';
    loginLink.hidden = Boolean(token);
    loginLink.textContent = count ? '로그인하고 찜 가져오기' : '로그인';
  }

  transferButton.addEventListener('click', async () => {
    const token = access();
    if (!token || importing) return;
    importing = true;
    transferStatus.textContent = '찜한 하루를 가져오는 중이에요…';
    syncTransfer(token);
    let moved = 0, unavailable = 0;
    try {
      for (const entry of guestBookmarks().slice(0, 30)) {
        if (access() !== token) return;
        try {
          await api('/days/' + encodeURIComponent(entry.slice(9)) + '/reaction', {
            method: 'PUT', access: token, body: { kind: 'bookmark', active: true },
          });
          moved++;
        } catch (error) {
          if (error.status !== 404) throw error;
          unavailable++;
        }
        if (access() !== token) return;
        const remaining = guestReactions();
        remaining.delete(entry);
        localStorage.setItem(localKey, JSON.stringify([...remaining]));
      }
      transferStatus.textContent = `찜한 하루 ${moved}개를 가져왔어요.` + (unavailable ? ` 볼 수 없게 된 하루 ${unavailable}개는 제외했어요.` : '') + (guestBookmarks().length ? ' 남은 찜은 잠시 뒤에 이어서 가져올 수 있어요.' : '');
    } catch (error) {
      transferStatus.textContent = (moved ? `${moved}개를 가져왔어요. ` : '') + error.message;
    } finally {
      importing = false;
      if (access() !== token) transferStatus.textContent = '';
      void refreshLibrary();
    }
  });

  async function refreshLibrary() {
    const epoch = ++load;
    const token = access();
    syncTransfer(token);
    root.querySelector('[data-library-storage]').textContent = token ? '로그인한 계정에 저장한 원본 하루예요.' : '이 브라우저에 저장돼요. 로그인하면 계정으로 가져올 수 있어요.';
    root.querySelector('[data-library-account]').hidden = !token;
    root.querySelector('[data-own-section]').hidden = !token;
    own.replaceChildren();
    saved.replaceChildren();
    status.textContent = '보관함을 열고 있어요…';
    try {
      if (token) {
        const result = await api('/library', { access: token });
        if (load !== epoch) return;
        list(own, result.mine, '만들거나 추가한 일정이 아직 없어요.');
        list(saved, result.saved, '저장한 하루가 아직 없어요.');
        status.textContent = '';
        return;
      }
      const ids = guestBookmarks().map(value => value.slice(9)).reverse();
      const days = await Promise.all(ids.map(id => sample(id) || api('/days/' + encodeURIComponent(id), { access: null }).catch(() => null)));
      if (load !== epoch) return;
      list(saved, days.filter(Boolean), '저장한 하루가 아직 없어요.');
      status.textContent = '';
    } catch (error) { if (load === epoch) status.textContent = error.message; }
  }
  return refreshLibrary;
}

function dayPage() {
  root.innerHTML = '<section class="workspace"><div data-day><h1 class="sheet-title">하루를 열고 있어요…</h1></div></section>';
  const host = root.querySelector('[data-day]');
  const builtin = sample(id);
  if (builtin) { show(host, builtin); return; }

  const publicDay = api('/days/' + id, { access: null }).then(data => ({ data }), error => ({ error }));
  let load = 0;
  return async () => {
    const epoch = ++load;
    try {
      const result = await publicDay;
      const token = access();
      if (load !== epoch) return;
      let day = result.data;
      if (token && (day || result.error?.status === 404)) {
        try { day = await api('/mine/' + id, { access: token }); }
        catch (error) { if (!day) throw error; }
      }
      if (!day) throw result.error;
      if (load !== epoch) return;
      document.title = day.title + ' · 원하루';
      show(host, day);
    } catch (error) {
      if (load !== epoch) return;
      player?.destroy();
      player = null;
      host.innerHTML = `<h1 class="sheet-title">${escape(error.message)}</h1>
      <p><a class="pill" href="/">홈으로</a> ${!access() ? `<a class="pill" href="${escape(login())}">로그인</a>` : ''}</p>`;
    }
  };
}

function draw() {
  const query = new URLSearchParams(location.search);
  const edit = query.get('edit');
  const follow = query.get('follow');
  const date = query.get('date');
  const editorActions = { login, share, date: validDate(date) ? date : null, selectedStop: query.get('stop') };
  const notice = (title, body = '') => {
    root.innerHTML = `<section class="editor-card"><header class="editor-head"><h1>${escape(title)}</h1></header>${body}</section>`;
  };
  if (edit) {
    let epoch = 0;
    return async () => {
      const current = ++epoch;
      if (!access()) {
        notice('하루 일정표 편집', `<p><a class="crayon" href="${escape(login())}">로그인</a></p>`);
        return;
      }
      notice('일정표를 여는 중이에요…');
      try {
        const existing = await api('/edit/' + encodeURIComponent(edit));
        if (current === epoch) mountEditor(root, { ...editorActions, existing, recording: query.get('record') === '1' })();
      } catch (error) {
        if (current === epoch) notice(error.message, '<a class="pill" href="/library">보관함으로</a>');
      }
    };
  }
  if (!follow) return mountEditor(root, editorActions);

  notice('원본 하루를 불러오고 있어요…');
  const source = sample(follow) || api('/days/' + encodeURIComponent(follow), { access: null });
  Promise.resolve(source).then(day => {
    const prefilled = query.get('date');
    notice('내 달력에 복사', `<div class="follow-choose">
      <div class="follow-mini">${dial(day.stops, { compact: true, category: day.category, range: day.range })}</div>
      <div><h2>${escape(day.title)}</h2><a class="original-link" href="/day/${encodeURIComponent(day.id)}">원본 하루 보기</a></div>
      <form class="editor-form"><p>선택한 날짜의 내 일정으로 복사돼요. 시간과 장소를 바꿀 수 있어요.</p>${access() ? '' : '<p>내 달력과 보관함에 추가하려면 로그인해야 해요.</p>'}<label>내 일정 날짜<input type="date" name="date" value="${validDate(prefilled) ? escape(prefilled) : ''}"${day.availableFrom ? ` min="${escape(day.availableFrom)}" max="${escape(day.until)}"` : ''} required></label>
      <button class="crayon" type="submit">${icon('follow', 19)} 내 달력에 복사</button><p role="status"></p></form>
      </div>`);
    const form = root.querySelector('form');
    const submit = form.querySelector('[type="submit"]');
    const status = form.querySelector('[role="status"]');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const date = form.elements.date.value;
      if (submit.disabled || !validDate(date)) return;
      const token = access();
      if (!token) {
        const returnTo = '/draw?' + new URLSearchParams({ follow: day.id, date });
        location.assign(login(returnTo));
        return;
      }
      submit.disabled = true;
      status.textContent = '보관함에 내 일정으로 추가하는 중이에요…';
      try {
        const { id } = await api('/days/' + encodeURIComponent(day.id) + '/follow/' + date, { method: 'PUT', access: token });
        location.assign('/draw?edit=' + encodeURIComponent(id));
      } catch (error) {
        status.textContent = error.message;
        submit.disabled = false;
      }
    });
  }).catch(error => notice(error.message, '<a class="pill" href="/">공개 피드로</a>'));
}

let update;
if (screen === 'home') home();
if (screen === 'draw') update = draw();
if (screen === 'library') update = library();
if (screen === 'day') update = dayPage();
if (screen === 'calendar') update = mountCalendar(root, { api, login, access });
if (screen === 'events') mountEvents(root, { api });
if (screen === 'event') update = mountEvent(root, { api, login, access, source: root.dataset.source, id });
if (['draw', 'event', 'events'].includes(screen)) mountPencilPickers(root);

let lastUser;
async function authChanged() {
  const token = access();
  const user = window.daylogAuth?.user()?.id || null;
  if (user === lastUser) return;
  lastUser = user;
  const epoch = ++authEpoch;
  accountReactions = new Set();
  player?.syncReactions();
  if (update) void update();
  if (!token || !['home', 'day'].includes(screen)) return;
  try {
    const rows = await api('/reactions', { access: token });
    if (epoch !== authEpoch) return;
    accountReactions = new Set(rows.map(row => key(row.day_key, row.kind)));
    player?.syncReactions();
  } catch (error) { if (epoch === authEpoch) message(error.message); }
}
window.addEventListener('duck-auth-changed', authChanged);
window.addEventListener('storage', () => { if (!access()) player?.syncReactions(); });
void authChanged();
