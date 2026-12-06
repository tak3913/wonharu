import { request } from '../daylog/api.js';
import { dial, escape, icon } from './art.js';
import { mountEditor } from './editor.js';
import { dateLabel, samples, themeFor, themes, validDate } from './model.js';
import { mountPlayer } from './player.js';

const root = document.querySelector('#wonharu');
const { screen, id } = root.dataset;
const api = (path, options) => request('/wonharu' + path, options);
const login = () => '/login?next=' + encodeURIComponent(location.pathname + location.search);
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
    if (kind === 'bookmark') message(active ? '보관함에 저장했어요.' : '보관함에서 꺼냈어요.');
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

const actions = { hasReaction, react, share };
function show(host, day) {
  player?.destroy();
  player = mountPlayer(host, day, actions);
}

function card(day, editable = false) {
  const href = '/day/' + encodeURIComponent(day.id);
  const label = [themeFor(day.category).label, dateLabel(day.date), day.location, day.visibility === 'private' ? '비공개' : ''].filter(Boolean).join(' · ');
  const thumbnail = day.cover ? `<img class="card-cover" loading="lazy" src="${escape(day.cover.url)}" alt="">` : icon('right', 19);
  const link = `<a class="day-card" href="${href}">
    ${dial(day.stops, { compact: true, category: day.category })}<div><h3>${escape(day.title)}</h3><small>${escape(label)}</small></div>${thumbnail}</a>`;
  return editable
    ? `<article class="own-card">${link}<a class="edit-day" href="/draw?edit=${encodeURIComponent(day.id)}">${icon('pencil', 16)} 일정 편집</a></article>`
    : link;
}
const sample = id => samples.find(day => day.id === id);

function home() {
  root.innerHTML = `<section class="workspace"><div class="filters" aria-label="하루 분류"></div><div data-feature></div><p class="feed-note" role="status" hidden></p></section>
  <section class="more"><h2>다른 하루 둘러보기</h2><div class="day-grid"></div></section>`;
  const filterList = root.querySelector('.filters');
  const feature = root.querySelector('[data-feature]');
  const more = root.querySelector('.more');
  const notice = root.querySelector('.feed-note');
  const filters = { all: '추천', ...Object.fromEntries(Object.entries(themes).map(([key, theme]) => [key, theme.filter])) };
  const feeds = new Map();
  let filter = 'all', fetchId = 0;
  filterList.innerHTML = Object.entries(filters).map(([id, label]) => `<button class="pill" type="button" data-filter="${id}">${label}</button>`).join('');

  function render(keepFeatured = false) {
    for (const button of filterList.children) button.setAttribute('aria-pressed', button.dataset.filter === filter);
    const days = [...samples, ...(feeds.get(filter) || feeds.get('all') || [])].filter(day => filter === 'all' || filter === day.category);
    if (days.length) {
      if (!keepFeatured || !feature.querySelector('.feature')) show(feature, days[0]);
    } else {
      player?.destroy();
      player = null;
      feature.innerHTML = `<h1 class="sheet-title">${feeds.has(filter) ? '아직 공개된 하루가 없어요' : '하루를 둘러보고 있어요…'}</h1><p><a class="crayon" href="/draw">내 하루 그리기</a></p>`;
    }
    more.hidden = days.length < 2;
    more.querySelector('.day-grid').innerHTML = days.slice(1).map(card).join('');
  }
  async function loadFeed() {
    const theme = filter;
    const epoch = ++fetchId;
    notice.hidden = true;
    render();
    try {
      const query = theme === 'all' ? '' : '?theme=' + theme;
      feeds.set(theme, await api('/feed' + query, { access: null }));
      if (epoch === fetchId) render(true);
    } catch {
      if (epoch !== fetchId) return;
      if (!feature.querySelector('.feature')) feature.querySelector('h1').textContent = '공개된 하루를 불러오지 못했어요';
      notice.textContent = '공개 기록에 연결하지 못했어요.';
      notice.hidden = false;
    }
  }

  filterList.addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button || button.dataset.filter === filter) return;
    filter = button.dataset.filter;
    void loadFeed();
  });
  void loadFeed();
}

function library() {
  root.innerHTML = `<article class="library-pane"><h1>보관함</h1>
  <div class="library-links"><a class="crayon" href="/draw">${icon('pencil', 20)} 하루 그리기</a>
  <a data-library-login href="${escape(login())}">로그인</a></div>
  <p data-library-status role="status">보관함을 열고 있어요…</p>
  <section data-own-section hidden><h2>내가 그린 하루</h2><div class="day-grid" data-own></div></section>
  <section><h2>저장한 하루</h2><div class="day-grid" data-saved></div></section>
  <p><a href="/my-log">기존 세일로 내 기록</a></p></article>`;
  const status = root.querySelector('[data-library-status]');
  const loginLink = root.querySelector('[data-library-login]');
  const own = root.querySelector('[data-own]');
  const saved = root.querySelector('[data-saved]');
  function list(node, days, empty) { node.innerHTML = days.length ? days.map(day => card(day, node === own)).join('') : `<p>${empty}</p>`; }

  let load = 0;
  return async () => {
    const epoch = ++load;
    const token = access();
    loginLink.hidden = Boolean(token);
    root.querySelector('[data-own-section]').hidden = !token;
    own.replaceChildren();
    saved.replaceChildren();
    status.textContent = '보관함을 열고 있어요…';
    try {
      if (token) {
        const result = await api('/library', { access: token });
        if (load !== epoch) return;
        list(own, result.mine, '그린 하루가 아직 없어요.');
        list(saved, result.saved, '저장한 하루가 아직 없어요.');
        status.textContent = '';
        return;
      }
      const ids = [...guestReactions()].filter(value => value.startsWith('bookmark:')).map(value => value.slice(9)).reverse();
      const days = await Promise.all(ids.map(id => sample(id) || api('/days/' + encodeURIComponent(id), { access: null }).catch(() => null)));
      if (load !== epoch) return;
      list(saved, days.filter(Boolean), '저장한 하루가 아직 없어요.');
      status.textContent = '로그인 전 저장한 하루는 이 브라우저에 있어요.';
    } catch (error) { if (load === epoch) status.textContent = error.message; }
  };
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
      if (!day) {
        if (!token || result.error.status !== 404) throw result.error;
        day = await api('/mine/' + id, { access: token });
      }
      if (load !== epoch) return;
      if (!host.querySelector('.feature') || !result.data) {
        document.title = day.title + ' · 원하루';
        show(host, day);
      }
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
  const editorActions = { login, share };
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
        if (current === epoch) mountEditor(root, { ...editorActions, existing })();
      } catch (error) {
        if (current === epoch) notice(error.message, '<a class="pill" href="/library">보관함으로</a>');
      }
    };
  }
  if (!follow) return mountEditor(root, editorActions);

  let syncAuth;
  notice('원본 하루를 불러오고 있어요…');
  const source = sample(follow) || api('/days/' + encodeURIComponent(follow), { access: null });
  Promise.resolve(source).then(day => {
    notice('이 하루 따라 하기', `<div class="follow-choose">
      <div class="follow-mini">${dial(day.stops, { compact: true, category: day.category })}</div>
      <div><h2>${escape(day.title)}</h2><a class="original-link" href="/day/${encodeURIComponent(day.id)}">원본 하루 보기</a></div>
      <form class="editor-form"><label>따라 할 날짜<input type="date" name="date" required></label>
      <button class="crayon" type="submit">${icon('follow', 19)} 내 일정으로 가져오기</button><p role="status"></p></form>
      </div>`);
    root.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const date = event.target.elements.date.value;
      if (!validDate(date)) {
        event.target.querySelector('[role="status"]').textContent = '따라 할 날짜를 선택해주세요.';
        return;
      }
      syncAuth = mountEditor(root, { ...editorActions, source: day, date });
      syncAuth();
      const title = root.querySelector('h1');
      title.tabIndex = -1;
      title.focus();
    });
  }).catch(error => notice(error.message, '<a class="pill" href="/">공개 피드로</a>'));
  return () => syncAuth?.();
}

let update;
if (screen === 'home') home();
if (screen === 'draw') update = draw();
if (screen === 'library') update = library();
if (screen === 'day') update = dayPage();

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
