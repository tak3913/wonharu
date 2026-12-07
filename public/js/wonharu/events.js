import { mapLink } from '../daylog/map.js';
import { compareEventDates, eventDayStatus, eventRangeStatus, eventSessions, eventVisitLabel, ticketKind, ticketLabels, weekendPicks } from './event-days.js';
import { seoulDate, weekendRange } from '../calendar-grid.js';
import { escape, icon } from './art.js';
import { dateLabel, hasLocation, validDate, visibilityLabels } from './model.js';

const route = (source, id) => '/seoul-events/' + encodeURIComponent(source) + '/' + encodeURIComponent(id);
const period = event => event.startDate === event.endDate ? dateLabel(event.startDate) : dateLabel(event.startDate) + ' – ' + dateLabel(event.endDate);
const poster = (event, eager = false) => event.image
  ? `<img src="${escape(event.image)}" alt="" loading="${eager ? 'eager' : 'lazy'}">`
  : `<div class="event-no-image" aria-hidden="true">${icon('image', 40)}</div>`;
const minutes = value => {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
};

const areaKey = value => (value || '').normalize('NFC').toLocaleLowerCase('ko').replace(/\s/g, '');
const eventListHref = ({ date, area, weekend, sort, category, free } = {}) => {
  const query = new URLSearchParams();
  if (date) query.set('date', date);
  if (area) query.set('area', area);
  if (weekend) query.set('weekend', '1');
  if (sort) query.set('sort', 'ending');
  if (free) query.set('free', '1');
  if (category && category !== 'all') query.set('category', category);
  return '/seoul-events' + (query.size ? '?' + query : '');
};

export function matchesEventArea(event, area, neighborhoods) {
  const query = areaKey(area);
  const key = query.length > 2 ? query.replace(/동$/, '') : query;
  if (!key) return true;
  const neighborhood = neighborhoods.find(item => areaKey(item.label) === key);
  const terms = neighborhood ? neighborhood.keywords.map(areaKey) : [key];
  const location = areaKey([event.area, event.address, event.place].join(' '));
  return terms.some(term => location.includes(term));
}

const areaForm = (id, area = '') => `<form class="event-area-search" role="search">
  <label for="${id}">서울 지역 검색</label><div>
  <input type="search" id="${id}" name="area" value="${escape(area)}" maxlength="40" placeholder="성수, 연남, 종로구">
  <button type="submit" class="pill">검색</button></div></form>`;

const eventKey = event => event.source + ':' + event.id;
const previewKey = 'wonharu:event-preview:v1';
function rememberEvent(grid, getEvents) {
  grid.addEventListener('click', click => {
    const card = click.target.closest('[data-event-reference]');
    if (!card) return;
    const event = getEvents()?.find(item => eventKey(item) === card.dataset.eventReference);
    if (!event) return;
    try { sessionStorage.setItem(previewKey, JSON.stringify({ event, expires: Date.now() + 300000 })); } catch {}
  });
}

function eventPreview(source, id) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(previewKey));
    const event = cached?.event;
    if (cached?.expires > Date.now() && event?.source === source && event?.id === id) return event;
  } catch {}
  return null;
}

function eventFacts(event, range) {
  const operating = eventRangeStatus(event, range);
  return `${event.schedule ? `<p>${escape(event.schedule)}</p>` : ''}
    ${operating === 'unknown' ? '<p class="event-unconfirmed">운영일 확인 필요</p>' : operating === 'open' && !event.schedule ? '<p>운영일 확인됨</p>' : ''}
    <p class="event-visit-kind">${eventVisitLabel(event)}</p>
    <p><strong>${ticketLabels[ticketKind(event.price)]}</strong>${event.studentDiscount ? ' · ' + escape(event.studentDiscount) : ''}</p>`;
}

function eventCards(events, categories, query = '', range) {
  return events.map(event => `<a class="seoul-event" data-event-reference="${escape(eventKey(event))}" href="${route(event.source, event.id) + escape(query)}">
    ${poster(event)}<div><small>${escape(categories.get(event.category))}${event.credit ? ' · ' + escape(event.credit) : ''}</small>
    <h3>${escape(event.title)}</h3><p>${escape(event.place || '장소 확인 중')}</p><p>개최 ${period(event)}</p>
    <div class="event-facts">${eventFacts(event, range)}</div></div></a>`).join('');
}

export function mountWeeklyEvents(host, { api }) {
  let area = '', data;
  host.innerHTML = `<section class="editor-card seoul-events weekly-events" aria-labelledby="weekly-title">
    <header class="editor-head"><h2 id="weekly-title">이번 주 행사 둘러보기</h2>
    <a class="pill" data-see-all href="/seoul-events">행사 더 보기</a></header>
    ${areaForm('weekly-area')}<div class="filters" aria-label="추천 지역" data-areas></div>
    <p role="status" data-status>이번 주 행사를 불러오는 중이에요…</p>
    <div class="seoul-events-grid"></div></section>`;
  const form = host.querySelector('form');
  const input = form.elements.area;
  const chips = host.querySelector('[data-areas]');
  const grid = host.querySelector('.seoul-events-grid');
  rememberEvent(grid, () => data?.events);
  const status = host.querySelector('[data-status]');
  const more = host.querySelector('[data-see-all]');
  function render() {
    more.href = eventListHref({ area });
    if (!data) return;
    const matching = data.events.filter(event => matchesEventArea(event, area, data.neighborhoods));
    const range = period({ startDate: data.range.from, endDate: data.range.to });
    for (const chip of chips.children) chip.setAttribute('aria-pressed', String(areaKey(chip.dataset.area) === areaKey(area)));
    status.textContent = matching.length
      ? `${range} · ${area || '서울 전체'} 행사 ${matching.length}개${data.partial ? ' · 일부 출처의 결과만 표시합니다.' : ''}`
      : `${range} · ${area || '서울'}에서 표시할 행사를 찾지 못했어요.${data.partial ? ' 일부 출처의 결과만 확인했어요.' : ''}`;
    const first = [...new Set([...weekendPicks(matching, weekendRange()), ...matching])].slice(0, 6);
    grid.innerHTML = eventCards(first, new Map(data.categories), more.search, data.range);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    area = input.value.trim();
    render();
  });
  input.addEventListener('input', () => {
    if (!input.value && area) { area = ''; render(); }
  });
  chips.addEventListener('click', event => {
    const chip = event.target.closest('[data-area]');
    if (!chip) return;
    input.value = area = chip.dataset.area;
    render();
  });
  api('/seoul-events', { access: null }).then(result => {
    data = result;
    chips.innerHTML = [{ label: '서울 전체', value: '' }, ...data.neighborhoods.map(item => ({ label: item.label, value: item.label }))]
      .map(({ label, value }) => `<button class="pill" type="button" data-area="${escape(value)}">${escape(label)}</button>`).join('');
    render();
  }).catch(error => { status.textContent = error.message; });
}

export function endingExhibitions(events, today) {
  return events.filter(event => event.category === 'exhibition' && validDate(event.endDate)
    && event.startDate <= today && event.endDate >= today)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.title.localeCompare(b.title, 'ko'));
}

export function mountEvents(host, { api }) {
  let request = 0;
  const params = new URLSearchParams(location.search);
  const initial = params.get('date');
  let weekend = !validDate(initial) && params.get('weekend') === '1';
  let sort = params.get('sort') === 'ending';
  let free = params.get('free') === '1';
  let filter = sort ? 'exhibition' : (params.get('category') || 'all');
  let area = (params.get('area') || '').trim().slice(0, 40);
  host.innerHTML = `<section class="editor-card seoul-events" id="seoul-events"><header class="editor-head">
    <h1>행사 둘러보기</h1></header><div class="events-tools">
    <label>날짜별로 보기<input type="date" name="event-date" value="${validDate(initial) ? escape(initial) : ''}"></label>
    <button type="button" class="pill" data-any-date>이번 주</button>
    <button type="button" class="pill" data-weekend aria-pressed="false">이번 주말</button>
    <span class="event-range" data-event-range></span></div>
    ${areaForm('event-area')}
    <div class="event-filter-line"><div class="filters" aria-label="행사 분류" data-categories></div>
    <button type="button" class="pill" data-free aria-pressed="false">무료</button>
    <button type="button" class="pill" data-ending aria-pressed="false">전시 곧 종료순</button></div>
    <section data-weekend-picks hidden><h2>이번 주말 추천</h2><div class="seoul-events-grid"></div></section>
    <h2 data-list-title>전체 행사</h2><p role="status" data-status></p><div class="seoul-events-grid" data-event-list></div></section>`;
  const date = host.querySelector('[name="event-date"]');
  const form = host.querySelector('form');
  const grid = host.querySelector('[data-event-list]');
  const picks = host.querySelector('[data-weekend-picks]');
  const picksGrid = picks.querySelector('.seoul-events-grid');
  rememberEvent(grid, () => data?.events);
  rememberEvent(picksGrid, () => data?.events);
  const status = host.querySelector('[data-status]');
  const tabs = host.querySelector('[data-categories]');
  const weekendButton = host.querySelector('[data-weekend]');
  const endingButton = host.querySelector('[data-ending]');
  const rangeText = host.querySelector('[data-event-range]');
  const freeButton = host.querySelector('[data-free]');
  const selectionHref = () => eventListHref({ date: date.value, area, weekend, sort, category: filter, free });
  const queued = new Map(), requested = new Set(), rendered = new WeakMap();
  let loading = 0, data;
  let renderTimer;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      const item = data?.events.find(event => eventKey(event) === entry.target.dataset.eventReference);
      if (item) enqueue(item);
    }
  }, { rootMargin: '180px' });

  function enqueue(event) {
    const key = eventKey(event);
    if (event.source === 'db' || event.source === 'official' || requested.has(key)) return;
    queued.set(key, event);
    void hydrate();
  }

  async function hydrate() {
    if (!data || loading >= 4 || !queued.size) return;
    const [key, event] = queued.entries().next().value;
    queued.delete(key);
    requested.add(key);
    const loaded = data;
    loading++;
    try {
      const detail = await api(route(event.source, event.id) + '?date=' + loaded.range.from, { access: null });
      if (data === loaded) {
        const index = loaded.events.indexOf(event);
        if (index !== -1) loaded.events[index] = { ...event, ...detail, operatingStatus: eventRangeStatus(detail, loaded.range) };
      }
    } catch { /* Leave the original listing when the provider detail is unavailable. */ }
    finally {
      loading--;
      if (data === loaded) {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(show, 120);
      }
      void hydrate();
    }
  }

  function show() {
    history.replaceState(null, '', selectionHref());
    if (!data) return;
    const categories = new Map(data.categories);
    const candidates = data.events.filter(event => event.operatingStatus !== 'closed'
      && (filter === 'all' || event.category === filter) && matchesEventArea(event, area, data.neighborhoods));
    if (free) for (const event of candidates) if (ticketKind(event.price) === 'unknown') enqueue(event);
    const available = sort ? endingExhibitions(candidates, seoulDate()) : [...candidates].sort(compareEventDates);
    const visible = free ? available.filter(event => ticketKind(event.price) === 'free') : available;
    freeButton.setAttribute('aria-pressed', String(free));
    endingButton.setAttribute('aria-pressed', String(sort));
    rangeText.textContent = period({ startDate: data.range.from, endDate: data.range.to });
    const query = selectionHref().slice('/seoul-events'.length);
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.category === filter));
    const recommended = date.value || sort ? [] : weekendPicks(visible, weekendRange()).slice(0, 6);
    picks.hidden = !recommended.length;
    const drawCards = (target, events) => {
      const html = eventCards(events, categories, query, data.range);
      if (rendered.get(target) !== html) {
        for (const card of target.children) observer.unobserve(card);
        rendered.set(target, html);
        target.innerHTML = html;
        for (const card of target.children) if (!requested.has(card.dataset.eventReference)) observer.observe(card);
      }
    };
    drawCards(picksGrid, recommended);
    drawCards(grid, visible);
    status.textContent = free && (loading || queued.size) ? '공식 요금을 확인하고 있어요…'
      : visible.length ? (data.partial ? '일부 행사 출처의 결과를 표시하고 있어요.' : '개최일이 빠른 순서로 볼 수 있어요.')
        : (sort ? '선택한 조건에 맞는 진행 중 전시가 없어요.' : '선택한 조건에 맞는 서울 행사가 없어요.');
  }

  async function load() {
    const attempt = ++request;
    data = null;
    requested.clear();
    queued.clear();
    observer.disconnect();
    rendered.delete(grid);
    rendered.delete(picksGrid);
    picks.hidden = true;
    picksGrid.replaceChildren();
    grid.replaceChildren();
    tabs.replaceChildren();
    history.replaceState(null, '', selectionHref());
    const query = date.value ? '?date=' + date.value : weekend ? '?weekend=1' : '';
    weekendButton.setAttribute('aria-pressed', String(weekend));
    endingButton.setAttribute('aria-pressed', String(sort));
    rangeText.textContent = '';
    status.textContent = '서울 행사를 불러오는 중이에요…';
    try {
      const result = await api('/seoul-events' + query, { access: null });
      if (attempt !== request) return;
      data = result;
      if (filter !== 'all' && !data.categories.some(([key]) => key === filter)) filter = 'all';
      tabs.innerHTML = [['all', '전체'], ...data.categories].map(([key, title]) =>
        `<button class="pill" type="button" data-category="${escape(key)}">${escape(title)}</button>`).join('');
      show();
    } catch (error) {
      if (attempt === request) status.textContent = error.message;
    }
  }

  tabs.addEventListener('click', event => {
    const tab = event.target.closest('[data-category]');
    if (!data || !tab) return;
    filter = tab.dataset.category;
    if (filter !== 'exhibition') sort = false;
    show();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    area = form.elements.area.value.trim();
    show();
  });
  form.elements.area.addEventListener('input', event => {
    if (!event.target.value && area) { area = ''; show(); }
  });
  date.addEventListener('change', () => { weekend = false; void load(); });
  host.querySelector('[data-any-date]').addEventListener('click', () => { weekend = false; date.value = ''; void load(); });
  weekendButton.addEventListener('click', () => { weekend = true; date.value = ''; void load(); });
  freeButton.addEventListener('click', () => { free = !free; show(); });
  endingButton.addEventListener('click', () => {
    sort = !sort;
    filter = 'exhibition';
    endingButton.setAttribute('aria-pressed', String(sort));
    show();
  });
  void load();
}

export function mountEvent(host, { api, access, login, source, id }) {
  const query = new URLSearchParams(location.search);
  const requestedDate = query.get('date');
  const eventPath = route(source, id);
  const weekend = query.get('weekend') === '1';
  const draftKey = 'wonharu:event-visit:' + eventPath;
  let draft;
  try { draft = JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
  const date = query.has('visit') ? requestedDate : draft?.date || requestedDate;
  const back = eventListHref({ date: validDate(requestedDate) && !weekend ? requestedDate : null, area: (query.get('area') || '').slice(0, 40),
    weekend, sort: query.get('sort') === 'ending', category: query.get('category'), free: query.get('free') === '1' });
  let refreshTargets;
  const preview = eventPreview(source, id);
  host.innerHTML = preview
    ? `<section class="editor-card event-detail">
      <a class="text-button" href="${escape(back)}">${icon('left', 17)} 서울 행사 둘러보기</a>
      <div class="event-overview">${poster(preview, true)}<div><h1>${escape(preview.title)}</h1>
      <dl><dt>개최 기간</dt><dd>${period(preview)}</dd><dt>장소</dt><dd>${escape([preview.place, preview.address].filter(Boolean).join(' · '))}</dd></dl>
      <p role="status">운영 시간과 공식 안내를 불러오는 중이에요…</p></div></div></section>`
    : '<p class="editor-card" role="status">행사를 불러오는 중이에요…</p>';
  api(eventPath + (validDate(date) ? '?date=' + date : ''), { access: null }).then(event => {
    const today = seoulDate();
    const validVisit = validDate(date) && date >= event.startDate && date <= event.endDate;
    const visitWindow = weekend ? weekendRange(today) : { from: today, to: today };
    const suggested = today > visitWindow.from ? today : visitWindow.from;
    let prefill = validVisit ? date : suggested < event.startDate ? event.startDate : suggested > event.endDate ? event.endDate : suggested;
    while (!validVisit && prefill < event.endDate && eventDayStatus(event, prefill) === 'closed') {
      prefill = new Date(Date.parse(prefill) + 86400000).toISOString().slice(0, 10);
    }
    const official = event.venueSource || event.links[0]?.url;
    const sourceInfo = official
      ? `<a href="${escape(official)}" target="_blank" rel="noopener noreferrer">공식 안내에서 확인 ↗</a>`
      : '제공처에서 확인 필요';
    const address = [event.place, event.address].filter(Boolean).join(' · ');
    const map = hasLocation(event) ? mapLink(event.latitude, event.longitude, event.place)
      : event.address ? 'https://map.kakao.com/link/search/' + encodeURIComponent(event.address) : null;
    const safeTime = key => {
      const value = query.get(key) ?? draft?.[key];
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';
    };
    host.innerHTML = `<section class="editor-card event-detail">
      <a class="text-button" href="${escape(back)}">${icon('left', 17)} 서울 행사 둘러보기</a>
      <div class="event-overview">${poster(event, true)}<div>
      ${event.credit ? `<p class="event-credit">${escape(event.credit)}</p>` : ''}
      <h1>${escape(event.title)}</h1>
      <dl><dt>개최 기간</dt><dd>${period(event)}</dd>
      <dt>행사장</dt><dd>${escape(address) || sourceInfo}${map ? ` <a href="${escape(map)}" target="_blank" rel="noopener noreferrer">지도에서 보기 ↗</a>` : ''}</dd>
      ${event.organizer && event.organizer !== event.place ? `<dt>주최</dt><dd>${escape(event.organizer)}</dd>` : ''}
      <dt>운영 시간</dt><dd>${escape(event.schedule) || sourceInfo}</dd>
      ${event.closure ? `<dt>휴관일</dt><dd>${escape(event.closure)}</dd>` : ''}
      <dt>요금</dt><dd><strong>${ticketLabels[ticketKind(event.price)]}</strong>${event.price && event.price !== ticketLabels[ticketKind(event.price)] ? ' · ' + escape(event.price) : event.price ? '' : ' · ' + sourceInfo}
      ${event.studentDiscount ? ' · ' + escape(event.studentDiscount) : ''}</dd>
      ${event.station ? `<dt>가까운 역</dt><dd>${escape(event.station)}</dd>` : ''}
      ${event.parking ? `<dt>주차</dt><dd>${escape(event.parking)}</dd>` : ''}
      <dt>예매·안내</dt><dd>${event.links.length ? event.links.map(link => `<a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.name)} ↗</a>`).join(' · ') : sourceInfo}</dd></dl>
      ${event.synopsis ? `<p class="event-synopsis">${escape(event.synopsis)}</p>` : ''}
      <button class="crayon" type="button" data-add-event aria-expanded="false" aria-controls="visit-event">${icon('follow', 19)} 내 원하루에 추가</button><p class="event-add-note">${eventVisitLabel(event)} · 선택한 날짜의 시간표에 한 칸이 추가돼요.</p>
      </div></div>
      <div id="visit-event" data-visit hidden><form class="editor-form visit-form">
      <h2>방문 일정 정하기</h2><p>방문 날짜와 시간을 정하면 같은 날의 원형 시간표에 일정 한 칸이 추가돼요.</p>
      <aside class="draft-notice" data-visit-login hidden><p>내 원하루에 추가하려면 로그인해야 해요. 지금 정한 날짜와 방문 시각은 같은 탭에서 이어서 입력할 수 있어요.</p><a data-login-visit class="pill">먼저 로그인하고 계속</a></aside>
      <p class="visit-hours-note">${event.schedule ? '확인된 운영시간 · ' + escape(event.schedule) : '운영 시간과 휴관일은 공식 안내에서 확인해 주세요.'}
      ${event.schedule && official ? ` <a href="${escape(official)}" target="_blank" rel="noopener noreferrer">공식 안내 ↗</a>` : ''}</p>
      <label data-sessions hidden>확인된 회차<select name="session"></select></label>
      <div class="visit-times"><label>방문 날짜<input name="date" type="date" value="${prefill}" min="${event.startDate}" max="${event.endDate}" required></label>
      <label>방문 시작<input name="start" type="time" value="${safeTime('start')}" required></label>
      <label>방문 종료<input name="end" type="time" value="${safeTime('end')}" required></label></div>
      <label data-target hidden>추가할 일정표<select name="day" disabled></select></label>
      <p class="visit-notice" data-public-notice hidden>공유한 일정표에 추가한 행사는 다른 사람도 볼 수 있어요.</p>
      <button class="crayon" type="submit" data-visit-submit>추가하고 편집하기</button><p role="status"></p>
      </form></div></section>`;
    const panel = host.querySelector('[data-visit]');
    const form = panel.querySelector('form');
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('[type="submit"]');
    const options = form.elements.day;
    const target = form.querySelector('[data-target]');
    const publicNotice = form.querySelector('[data-public-notice]');
    const guestNotice = form.querySelector('[data-visit-login]');
    const guestLogin = guestNotice.querySelector('a');
    const sessionField = form.elements.session;
    const fields = form.elements;
    function rememberVisit() {
      const values = { date: fields.date.value, start: fields.start.value, end: fields.end.value };
      try { sessionStorage.setItem(draftKey, JSON.stringify(values)); } catch {}
      const follow = new URLSearchParams(query);
      for (const [key, value] of Object.entries(values)) {
        if (value) follow.set(key, value);
        else follow.delete(key);
      }
      follow.set('visit', '1');
      guestLogin.href = login(eventPath + '?' + follow);
    }
    function showSessions() {
      const sessions = eventSessions(event, fields.date.value);
      const usesSessions = sessions.length > 0;
      sessionField.parentElement.hidden = !usesSessions;
      sessionField.disabled = !usesSessions;
      sessionField.required = usesSessions;
      fields.start.readOnly = usesSessions;
      sessionField.innerHTML = '<option value="">회차 선택</option>' + sessions.map(time => `<option>${time}</option>`).join('');
      sessionField.value = sessions.includes(fields.start.value) ? fields.start.value : '';
      if (usesSessions && !sessionField.value) fields.start.value = '';
    }
    let days = [], targetEpoch = 0;
    const showPublic = () => { publicNotice.hidden = !days.some(day => day.id === options.value && day.visibility !== 'private'); };
    refreshTargets = async () => {
      const attempt = ++targetEpoch;
      const token = access();
      guestNotice.hidden = Boolean(token);
      submit.textContent = token ? '추가하고 편집하기' : '로그인하고 이어서 추가';
      days = [];
      target.hidden = true;
      options.disabled = true;
      showPublic();
      submit.disabled = false;
      status.textContent = '';
      const chosen = form.elements.date.value;
      if (panel.hidden || !token || !validDate(chosen) || chosen < event.startDate || chosen > event.endDate) return;
      submit.disabled = true;
      try {
        const result = await api('/calendar?month=' + chosen.slice(0, 7), { access: token });
        if (attempt !== targetEpoch) return;
        days = result.filter(day => day.date === chosen);
        const placeholder = '<option value="">일정표 선택</option>';
        options.innerHTML = (days.length > 1 ? placeholder : '') +
          days.map(day => `<option value="${escape(day.id)}">${escape(day.title)}${day.visibility !== 'private' ? ' (' + visibilityLabels[day.visibility] + ')' : ''}</option>`).join('') +
          '<option value="new">새 하루 만들기</option>';
        target.hidden = !days.length;
        options.disabled = !days.length;
        options.required = Boolean(days.length);
        showPublic();
        submit.disabled = false;
      } catch (error) {
        if (attempt === targetEpoch) status.textContent = error.message + ' 날짜를 다시 고르면 재시도할 수 있어요.';
      }
    };
    const add = host.querySelector('[data-add-event]');
    function openVisit(focus) {
      if (panel.hidden) {
        panel.hidden = false;
        add.setAttribute('aria-expanded', 'true');
        showSessions();
        rememberVisit();
        void refreshTargets();
      }
      if (focus) form.elements.date.focus();
    }
    add.addEventListener('click', () => openVisit(true));
    if (query.has('visit') || draft) openVisit(false);
    form.addEventListener('input', () => { if (!panel.hidden) rememberVisit(); });
    fields.date.addEventListener('change', () => { showSessions(); rememberVisit(); void refreshTargets(); });
    sessionField.addEventListener('change', () => { fields.start.value = sessionField.value; rememberVisit(); });
    options.addEventListener('change', showPublic);
    form.addEventListener('submit', async click => {
      click.preventDefault();
      if (submit.disabled) return;
      const chosen = form.elements.date.value;
      const start = form.elements.start.value, end = form.elements.end.value;
      if (eventDayStatus(event, chosen) === 'closed') {
        status.textContent = '확인된 휴관일이에요. 다른 날짜를 선택해주세요.';
        return;
      }
      if (minutes(start) >= minutes(end)) {
        status.textContent = '종료 시각을 시작 시각보다 늦게 선택해주세요.';
        return;
      }
      const token = access();
      if (!token) {
        rememberVisit();
        location.assign(guestLogin.href);
        return;
      }
      const dayId = !options.disabled && options.value && options.value !== 'new' ? options.value : null;
      submit.disabled = true;
      const editing = [...form.querySelectorAll('input, select')].filter(field => !field.disabled);
      for (const field of editing) field.disabled = true;
      status.textContent = '원형 시간표에 추가하는 중이에요…';
      try {
        const result = await api('/calendar/' + chosen + '/events/' + event.source + '/' + encodeURIComponent(event.id), {
          method: 'PUT', access: token, body: {
            dayId, createSeparate: options.value === 'new' && Boolean(days.length),
            allowPublic: days.some(day => day.id === dayId && day.visibility !== 'private'),
            start: minutes(start), end: minutes(end),
          },
        });
        try { sessionStorage.removeItem(draftKey); } catch {}
        location.assign('/draw?' + new URLSearchParams({ edit: result.id, stop: result.stopId }));
      } catch (error) {
        status.textContent = error.message;
        for (const field of editing) field.disabled = false;
        submit.disabled = false;
      }
    });
  }).catch(error => {
    host.innerHTML = `<section class="editor-card"><h1>${escape(error.message)}</h1><a class="pill" href="${escape(back)}">서울 행사 둘러보기</a></section>`;
  });
  return () => refreshTargets?.();
}
