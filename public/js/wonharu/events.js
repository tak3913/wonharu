import { mapLink } from '../daylog/map.js';
import { eventDayStatus } from './event-days.js';
import { seoulDate, weekendRange } from '../calendar-grid.js';
import { escape, icon } from './art.js';
import { dateLabel, hasLocation, validDate } from './model.js';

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
const eventListHref = ({ date, area, weekend, sort, category } = {}) => {
  const query = new URLSearchParams();
  if (date) query.set('date', date);
  if (area) query.set('area', area);
  if (weekend) query.set('weekend', '1');
  if (sort) query.set('sort', 'ending');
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

const previewKey = 'wonharu:event-preview:v1';
function rememberEvent(grid, getEvents) {
  grid.addEventListener('click', click => {
    const card = click.target.closest('[data-event-reference]');
    if (!card) return;
    const event = getEvents()?.find(item => item.source + ':' + item.id === card.dataset.eventReference);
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

function eventCards(events, categories, query = '') {
  return events.map(event => `<a class="seoul-event" data-event-reference="${escape(event.source + ':' + event.id)}" href="${route(event.source, event.id) + escape(query)}">
    ${poster(event)}<div><small>${escape(categories.get(event.category))}${event.credit ? ' · ' + escape(event.credit) : ''}</small>
    <h3>${escape(event.title)}</h3><p>${escape(event.place || '장소 확인 중')}</p><p>${period(event)}</p>${event.operatingStatus === 'unknown' ? '<p class="event-unconfirmed">운영일 확인 필요</p>' : ''}</div></a>`).join('');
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
    grid.innerHTML = eventCards(matching.slice(0, 6), new Map(data.categories), more.search);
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
    <button type="button" class="pill" data-ending aria-pressed="false">전시 곧 종료순</button></div>
    <p role="status" data-status></p><div class="seoul-events-grid"></div></section>`;
  const date = host.querySelector('[name="event-date"]');
  const form = host.querySelector('form');
  const grid = host.querySelector('.seoul-events-grid');
  rememberEvent(grid, () => data?.events);
  const status = host.querySelector('[data-status]');
  const tabs = host.querySelector('[data-categories]');
  const weekendButton = host.querySelector('[data-weekend]');
  const endingButton = host.querySelector('[data-ending]');
  const rangeText = host.querySelector('[data-event-range]');
  const selectionHref = () => eventListHref({ date: date.value, area, weekend, sort, category: filter });
  let data;

  function show() {
    history.replaceState(null, '', selectionHref());
    if (!data) return;
    const categories = new Map(data.categories);
    const available = sort ? endingExhibitions(data.events, seoulDate()) : data.events;
    const visible = available.filter(event => (filter === 'all' || event.category === filter) && matchesEventArea(event, area, data.neighborhoods));
    endingButton.setAttribute('aria-pressed', String(sort));
    rangeText.textContent = period({ startDate: data.range.from, endDate: data.range.to });
    const query = selectionHref().slice('/seoul-events'.length);
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.category === filter));
    status.textContent = visible.length
      ? (data.partial ? '일부 행사 정보를 표시하고 있어요. 운영일과 예매는 주최 측에서 확인해주세요.' : '개최 기간 기준이에요. 실제 운영일은 상세 안내에서 확인해주세요.')
      : (sort ? '선택한 조건에 맞는 진행 중 전시가 없어요.'
        : data.partial ? '표시할 행사가 없어요. 일부 행사 출처의 결과만 확인했어요.' : '선택한 조건에 맞는 서울 행사가 없어요.');
    grid.innerHTML = eventCards(visible, categories, query);
  }

  async function load() {
    const attempt = ++request;
    data = null;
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
  const date = query.get('date');
  const eventPath = route(source, id);
  const weekend = query.get('weekend') === '1';
  const back = eventListHref({ date: validDate(date) && !weekend ? date : null, area: (query.get('area') || '').slice(0, 40),
    weekend, sort: query.get('sort') === 'ending', category: query.get('category') });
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
    const official = event.links[0]?.url || event.venueSource;
    const sourceInfo = official
      ? `<a href="${escape(official)}" target="_blank" rel="noopener noreferrer">공식 안내에서 확인 ↗</a>`
      : '제공처에서 확인 필요';
    const address = [event.place, event.address].filter(Boolean).join(' · ');
    const map = hasLocation(event) ? mapLink(event.latitude, event.longitude, event.place)
      : event.address ? 'https://map.kakao.com/link/search/' + encodeURIComponent(event.address) : null;
    const safeTime = key => /^([01]\d|2[0-3]):[0-5]\d$/.test(query.get(key)) ? query.get(key) : '';
    host.innerHTML = `<section class="editor-card event-detail">
      <a class="text-button" href="${escape(back)}">${icon('left', 17)} 서울 행사 둘러보기</a>
      <div class="event-overview">${poster(event, true)}<div>
      ${event.credit ? `<p class="event-credit">${escape(event.credit)}</p>` : ''}
      <h1>${escape(event.title)}</h1>
      <dl><dt>개최 기간</dt><dd>${period(event)}</dd>
      <dt>행사장</dt><dd>${escape(address) || sourceInfo}${map ? ` <a href="${escape(map)}" target="_blank" rel="noopener noreferrer">지도에서 보기 ↗</a>` : ''}</dd>
      ${event.organizer && event.organizer !== event.place ? `<dt>주최</dt><dd>${escape(event.organizer)}</dd>` : ''}
      <dt>운영 시간</dt><dd>${escape(event.schedule) || sourceInfo}</dd>
      <dt>휴관일</dt><dd>${escape(event.closure) || sourceInfo}</dd>
      <dt>요금</dt><dd>${escape(event.price) || sourceInfo}</dd>
      <dt>예매·안내</dt><dd>${event.links.length ? event.links.map(link => `<a href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.name)} ↗</a>`).join(' · ') : sourceInfo}</dd></dl>
      ${event.synopsis ? `<p class="event-synopsis">${escape(event.synopsis)}</p>` : ''}
      <button class="crayon" type="button" data-add-event aria-expanded="false" aria-controls="visit-event">${icon('follow', 19)} 내 원하루에 추가</button><p class="event-add-note">선택한 날짜의 시간표에 행사 한 칸이 추가돼요.</p>
      </div></div>
      <div id="visit-event" data-visit hidden><form class="editor-form visit-form">
      <h2>방문 일정 정하기</h2><p>방문 날짜와 시간을 정하면 같은 날의 원형 시간표에 일정 한 칸이 추가돼요.</p>
      <div class="visit-times"><label>방문 날짜<input name="date" type="date" value="${prefill}" min="${event.startDate}" max="${event.endDate}" required></label>
      <label>방문 시작<input name="start" type="time" value="${safeTime('start')}" required></label>
      <label>방문 종료<input name="end" type="time" value="${safeTime('end')}" required></label></div>
      <p class="visit-hours-note">운영 시간과 휴관일은 공식 안내에서 확인해 주세요.</p><label data-target hidden>추가할 일정표<select name="day" disabled></select></label>
      <p class="visit-notice" data-public-notice hidden>공개한 일정표에 추가한 행사는 다른 사람도 볼 수 있어요.</p>
      <button class="crayon" type="submit">추가하고 편집하기</button><p role="status"></p>
      </form></div></section>`;
    const panel = host.querySelector('[data-visit]');
    const form = panel.querySelector('form');
    const status = form.querySelector('[role="status"]');
    const submit = form.querySelector('[type="submit"]');
    const options = form.elements.day;
    const target = form.querySelector('[data-target]');
    const publicNotice = form.querySelector('[data-public-notice]');
    let days = [], targetEpoch = 0;
    const showPublic = () => { publicNotice.hidden = !days.some(day => day.id === options.value && day.visibility === 'public'); };
    refreshTargets = async () => {
      const attempt = ++targetEpoch;
      const token = access();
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
          days.map(day => `<option value="${escape(day.id)}">${escape(day.title)}${day.visibility === 'public' ? ' (공개)' : ''}</option>`).join('') +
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
        void refreshTargets();
      }
      if (focus) form.elements.date.focus();
    }
    add.addEventListener('click', () => openVisit(true));
    if (query.has('visit')) openVisit(false);
    form.elements.date.addEventListener('change', refreshTargets);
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
        location.assign(login(eventPath + '?' + new URLSearchParams({ ...Object.fromEntries(query), date: chosen, start, end, visit: '1' })));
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
            allowPublic: days.some(day => day.id === dayId && day.visibility === 'public'),
            start: minutes(start), end: minutes(end),
          },
        });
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
