import { calendarDates, seoulDate, weekdays } from '../calendar-grid.js';
import { escape, icon } from './art.js';
import { dateLabel, validDate, visibilityLabels } from './model.js';

export function calendarExampleDate(current) {
  const today = new Date(current + 'T00:00:00Z');
  today.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 1) % 7);
  if (today.toISOString().slice(0, 7) !== current.slice(0, 7)) today.setUTCDate(today.getUTCDate() + 7);
  return today.toISOString().slice(0, 10);
}

const kinds = { plan: '예정', record: '기록' };

export function mountCalendar(host, { api, access, login }) {
  const current = seoulDate();
  const kindOf = day => day.kind || (day.date < current ? 'record' : 'plan');
  const query = new URLSearchParams(location.search);
  const initial = query.get('date');
  const exampleDate = calendarExampleDate(current);
  let showExampleOnOpen = !validDate(initial);
  let selected = validDate(initial) ? initial : current;
  let month = selected.slice(0, 7), filter = 'all', days = [], epoch = 0, guest = false;
  host.innerHTML = `<section class="editor-card calendar-page"><header class="editor-head"><h1>내 달력</h1></header>
  <div data-calendar-body></div></section>`;
  const body = host.querySelector('[data-calendar-body]');

  function render() {
    const [year, number] = month.split('-').map(Number);
    const byDate = new Map();
    for (const day of days) {
      if (filter !== 'all' && kindOf(day) !== filter) continue;
      if (!byDate.has(day.date)) byDate.set(day.date, []);
      byDate.get(day.date).push(day);
    }
    const list = byDate.get(selected) || [];
    const draw = '/draw?date=' + selected;
    body.innerHTML = `${guest ? `<p class="calendar-preview-note">예시 달력 · 로그인하면 내 일정과 기록을 볼 수 있어요. <a href="${escape(login())}">로그인</a></p>` : ''}
    <div class="calendar-head">
      <button class="pill" type="button" data-month="-1" aria-label="이전 달">${icon('left', 17)}</button>
      <h2>${year}년 ${number}월</h2>
      <button class="pill" type="button" data-month="1" aria-label="다음 달">${icon('right', 17)}</button>
      <button class="pill calendar-today" type="button" data-today>오늘</button></div>
      <div class="filters calendar-filters" aria-label="일정 구분">
      ${Object.entries({ all: '전체', ...kinds }).map(([key, label]) => `<button class="pill" type="button" data-kind="${key}" aria-pressed="${key === filter}">${label}</button>`).join('')}</div>
      <div class="won-calendar-grid">${weekdays.map(label => `<span class="calendar-weekday">${label}</span>`).join('')}
      ${calendarDates(year, number).map(date => {
        if (!date) return '<span class="calendar-gap"></span>';
        const entries = byDate.get(date) || [];
        return `<button type="button" class="calendar-cell" data-date="${date}" aria-pressed="${date === selected}"${date === current ? ' aria-current="date"' : ''}
        aria-label="${date}, 내 일정 ${entries.length}개"><span>${Number(date.slice(-2))}</span>
        ${entries.length ? `<small aria-hidden="true">${escape(entries[0].title)}${entries.length > 1 ? ' +' + (entries.length - 1) : ''}</small>` : ''}</button>`;
      }).join('')}</div>
      <section class="calendar-selection"><h3>${dateLabel(selected)}</h3>
      ${list.length ? `<ul>${list.map(day => {
        const kind = kindOf(day);
        const id = encodeURIComponent(day.id);
        if (guest) return `<li><a href="/day/${id}"><strong>${escape(day.title)}</strong><small>예시 기록 · 원형표와 사진 보기</small></a>
          <a class="crayon" href="/day/${id}?play=1">하루 재생</a></li>`;
        return `<li><a href="/day/${id}"><strong>${escape(day.title)}</strong><small>${kinds[kind] || ''} · ${visibilityLabels[day.visibility] || visibilityLabels.private}</small></a>
          <div class="calendar-entry-actions">
          ${kind === 'plan' ? `<a class="crayon" href="/draw?edit=${id}&amp;record=1">오늘 기록하기</a>`
            : `<a class="crayon" href="/day/${id}?play=1">하루 재생</a>`}
          <a class="pill" href="/draw?edit=${id}">편집</a></div></li>`;
      }).join('')}</ul>` : '<p>이 날짜에 표시할 일정이 없어요.</p>'}
      <a class="crayon" href="${draw}">${icon('pencil', 19)} 하루 그리기</a></section>`;
  }

  async function load(focus) {
    const attempt = ++epoch;
    days = [];
    const token = access();
    guest = !token;
    if (guest) {
      days = [{ id: 'seongsu-saturday', title: '성수에서 보낸 토요일', date: exampleDate, kind: 'record' }];
      if (showExampleOnOpen) { selected = exampleDate; showExampleOnOpen = false; }
      render();
      if (focus) body.querySelector(focus)?.focus();
      return;
    }
    body.innerHTML = '<p role="status">내 일정을 불러오는 중이에요…</p>';
    try {
      const loaded = await api('/calendar?' + new URLSearchParams({ month }), { access: token });
      if (attempt !== epoch) return;
      days = loaded;
      render();
      if (focus) body.querySelector(focus)?.focus();
    } catch (error) {
      if (attempt === epoch) body.innerHTML = `<p role="status">${escape(error.message)}</p><button class="pill" data-retry type="button">다시 시도</button>`;
    }
  }

  body.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-retry')) return void load();
    if (button.dataset.month || button.hasAttribute('data-today')) {
      const [year, number] = month.split('-').map(Number);
      const newMonth = button.dataset.month ? new Date(Date.UTC(year, number - 1 + Number(button.dataset.month), 1)).toISOString().slice(0, 7) : current.slice(0, 7);
      if (!validDate(newMonth + '-01')) return;
      month = newMonth;
      selected = month === current.slice(0, 7) ? current : month + '-01';
      history.replaceState(null, '', '?date=' + selected);
      return void load(button.dataset.month ? `[data-month="${button.dataset.month}"]` : '[data-today]');
    }
    if (button.dataset.kind) filter = button.dataset.kind;
    if (button.dataset.date) {
      selected = button.dataset.date;
      history.replaceState(null, '', '?date=' + selected);
    }
    render();
    body.querySelector(button.dataset.kind ? `[data-kind="${filter}"]` : `[data-date="${selected}"]`)?.focus();
  });
  return load;
}
