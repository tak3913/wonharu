import { seoulDate } from '../calendar-grid.js';
import { escape, icon } from './art.js';
import { dateLabel, validDate } from './model.js';

const route = (source, id) => '/seoul-events/' + encodeURIComponent(source) + '/' + encodeURIComponent(id);
const period = event => event.startDate === event.endDate ? dateLabel(event.startDate) : dateLabel(event.startDate) + ' – ' + dateLabel(event.endDate);
const poster = (event, eager = false) => event.image
  ? `<img src="${escape(event.image)}" alt="" loading="${eager ? 'eager' : 'lazy'}">`
  : `<div class="event-no-image" aria-hidden="true">${icon('image', 40)}</div>`;
const minutes = value => {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
};

export function mountEvents(host, { api }, home = false) {
  let filter = 'all', request = 0;
  const initial = new URLSearchParams(location.search).get('date');
  host.innerHTML = `<section class="editor-card seoul-events" id="seoul-events"><header class="editor-head">
    <${home ? 'h2' : 'h1'}>서울 행사 둘러보기</${home ? 'h2' : 'h1'}>${home ? '<a class="pill" data-see-all href="/seoul-events">행사 더 보기</a>' : ''}
    </header><div class="events-tools">
    <label>날짜별로 보기<input type="date" name="event-date" value="${validDate(initial) ? escape(initial) : ''}"></label>
    <button type="button" class="pill" data-any-date>이번 주</button></div>
    <div class="filters" aria-label="행사 분류" data-categories></div>
    <p role="status" data-status></p><div class="seoul-events-grid"></div></section>`;
  const date = host.querySelector('[name="event-date"]');
  const more = host.querySelector('[data-see-all]');
  const grid = host.querySelector('.seoul-events-grid');
  const status = host.querySelector('[data-status]');
  const tabs = host.querySelector('[data-categories]');
  let data;

  function show() {
    const categories = new Map(data.categories);
    const visible = data.events.filter(event => filter === 'all' || event.category === filter);
    const query = date.value ? '?date=' + date.value : '';
    if (more) more.href = '/seoul-events' + query;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', '' + (tab.dataset.category === filter));
    status.textContent = visible.length
      ? (data.partial ? '일부 행사 정보를 표시하고 있어요. 운영일과 예매는 주최 측에서 확인해주세요.' : '개최 기간 기준이에요. 실제 운영일은 상세 안내에서 확인해주세요.')
      : (data.partial ? '표시할 행사가 없어요. 일부 행사 출처는 연결되지 않았어요.' : '선택한 조건에 맞는 서울 행사가 없어요.');
    grid.innerHTML = visible.slice(0, home ? 6 : undefined).map(event => `<a class="seoul-event" href="${route(event.source, event.id) + query}">
      ${poster(event)}<div><small>${escape(categories.get(event.category))}${event.credit ? ' · ' + escape(event.credit) : ''}</small>
      <h3>${escape(event.title)}</h3><p>${escape(event.place || '장소 확인 중')}</p><p>${period(event)}</p></div></a>`).join('');
  }

  async function load() {
    const attempt = ++request;
    grid.replaceChildren();
    tabs.replaceChildren();
    const query = date.value ? '?date=' + date.value : '';
    if (!home) history.replaceState(null, '', '/seoul-events' + query);
    status.textContent = '서울 행사를 불러오는 중이에요…';
    try {
      const result = await api('/seoul-events' + query, { access: null });
      if (attempt !== request) return;
      data = result;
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
    show();
  });
  date.addEventListener('change', load);
  host.querySelector('[data-any-date]').addEventListener('click', () => { date.value = ''; void load(); });
  void load();
}

export function mountEvent(host, { api, access, login, source, id }) {
  const query = new URLSearchParams(location.search);
  const date = query.get('date');
  const eventPath = route(source, id);
  const back = '/seoul-events' + (validDate(date) ? '?date=' + date : '');
  let refreshTargets;
  host.innerHTML = '<p class="editor-card" role="status">행사를 불러오는 중이에요…</p>';
  api(eventPath + (validDate(date) ? '?date=' + date : ''), { access: null }).then(event => {
    const today = seoulDate();
    const validVisit = validDate(date) && date >= event.startDate && date <= event.endDate;
    const prefill = validVisit ? date : today < event.startDate ? event.startDate : today > event.endDate ? event.endDate : today;
    const safeTime = key => /^([01]\d|2[0-3]):[0-5]\d$/.test(query.get(key)) ? query.get(key) : '';
    host.innerHTML = `<section class="editor-card event-detail">
      <a class="text-button" href="${back}">${icon('left', 17)} 서울 행사 둘러보기</a>
      <div class="event-overview">${poster(event, true)}<div>
      ${event.credit ? `<p class="event-credit">${escape(event.credit)}</p>` : ''}
      <h1>${escape(event.title)}</h1>
      <dl><dt>개최 기간</dt><dd>${period(event)}</dd><dt>장소</dt><dd>${escape([event.place, event.address].filter(Boolean).join(' · ') || '공식 안내에서 확인')}</dd>
      ${event.schedule ? `<dt>운영 안내</dt><dd>${escape(event.schedule)}</dd>` : ''}${event.price ? `<dt>요금</dt><dd>${escape(event.price)}</dd>` : ''}</dl>
      ${event.synopsis ? `<p class="event-synopsis">${escape(event.synopsis)}</p>` : ''}
      ${event.links.length ? `<div class="file-tools">${event.links.map(link => `<a class="pill" href="${escape(link.url)}" target="_blank" rel="noopener noreferrer">${escape(link.name)} ↗</a>`).join('')}</div>` : ''}
      <button class="crayon" type="button" data-add-event aria-expanded="false" aria-controls="visit-event">${icon('follow', 19)} 내 원하루에 추가</button>
      </div></div>
      <div id="visit-event" data-visit hidden><form class="editor-form visit-form">
      <h2>방문 일정 정하기</h2><p>방문 날짜와 시간을 정하면 같은 날의 원형 시간표에 일정 한 칸이 추가돼요. 관람 가능 시간과 휴관일은 공식 안내에서 확인해주세요.</p>
      <div class="visit-times"><label>방문 날짜<input name="date" type="date" value="${prefill}" min="${event.startDate}" max="${event.endDate}" required></label>
      <label>방문 시작<input name="start" type="time" value="${safeTime('start')}" required></label>
      <label>방문 종료<input name="end" type="time" value="${safeTime('end')}" required></label></div>
      <label data-target hidden>추가할 일정표<select name="day" disabled></select></label>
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
      if (minutes(start) >= minutes(end)) {
        status.textContent = '종료 시각을 시작 시각보다 늦게 선택해주세요.';
        return;
      }
      const token = access();
      if (!token) {
        location.assign(login(eventPath + '?' + new URLSearchParams({ date: chosen, start, end, visit: '1' })));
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
    host.innerHTML = `<section class="editor-card"><h1>${escape(error.message)}</h1><a class="pill" href="${back}">서울 행사 둘러보기</a></section>`;
  });
  return () => refreshTargets?.();
}
