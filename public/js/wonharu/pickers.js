import { calendarDates, seoulDate, weekdays } from '../calendar-grid.js';
import { escape, icon } from './art.js';
import { validDate } from './model.js';

const fieldSelector = 'input:is([type=time],[type=date])';
const two = number => String(number).padStart(2, '0');
const asDate = date => date.toISOString().slice(0, 10);
const atUtc = date => new Date(date + 'T00:00:00Z');
const canEdit = field => !field.readOnly && !field.matches(':disabled');

function timeFields(value) {
  const [hour, minute] = (value || '12:00').split(':');
  const part = (name, label, unit, value, max) => `<div class="pencil-clock-part">
    <label>${label}<input name="${name}" type="number" min="0" max="${max}" inputmode="numeric" value="${escape(value)}" required></label>
    <div class="pencil-clock-steps">
      <button type="button" class="pill" data-clock-field="${name}" data-clock-step="-1" aria-label="${unit} 줄이기">−</button>
      <button type="button" class="pill" data-clock-field="${name}" data-clock-step="1" aria-label="${unit} 늘리기">+</button>
    </div></div>`;
  return `<div class="pencil-clock">
    ${part('hour', '시', '한 시간', hour, 23)}
    <span aria-hidden="true">:</span>
    ${part('minute', '분', '1분', minute, 59)}
  </div>
  <div class="pencil-quarters" aria-label="분 빠르게 선택">
    ${[0, 15, 30, 45].map(value => `<button class="pill" type="button" data-minute="${value}" aria-pressed="false">${two(value)}분</button>`).join('')}
  </div>`;
}

function dateFields(value) {
  return `<div class="pencil-month">
    <button type="button" class="pill" data-shift="-1" aria-label="이전 달">${icon('left', 18)}</button>
    <h3 data-month-label aria-live="polite"></h3>
    <button type="button" class="pill" data-shift="1" aria-label="다음 달">${icon('right', 18)}</button>
  </div>
  <div class="pencil-calendar" data-picker-days></div>
  <label class="pencil-date-entry">날짜 직접 입력<input name="typedDate" type="text" inputmode="numeric" placeholder="예: 2026-12-07" maxlength="10" value="${escape(value)}"></label>`;
}

export function mountPencilPickers(root) {
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') return;
  dialog.className = 'pencil-picker';
  dialog.id = 'wonharu-picker';
  dialog.setAttribute('aria-labelledby', 'wonharu-picker-title');
  document.body.append(dialog);
  let trigger, active;

  function open(field, button, label, focusInput = true) {
    if (!canEdit(field) || dialog.open) return;
    trigger = button;
    active = field;
    const isTime = field.type === 'time';
    dialog.innerHTML = `<form method="dialog" novalidate>
      <header><h2 id="wonharu-picker-title">${escape(label)}</h2>
      <button type="button" class="plain icon-button" data-picker-cancel aria-label="닫기">${icon('close', 20)}</button></header>
      ${isTime ? timeFields(field.value) : dateFields(field.value)}
      <p role="status" data-picker-status></p>
      <footer>${!field.required ? '<button type="button" class="pill" data-picker-clear>지우기</button>' : ''}
      <button type="button" class="pill" data-picker-cancel>취소</button>
      <button type="submit" class="crayon">선택 완료</button></footer>
    </form>`;
    const form = dialog.querySelector('form');
    const status = form.querySelector('[data-picker-status]');
    const finish = value => {
      dialog.close();
      if (!field.isConnected || !canEdit(field) || field.value === value) return;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    };
    for (const cancel of form.querySelectorAll('[data-picker-cancel]')) cancel.addEventListener('click', () => dialog.close());
    form.querySelector('[data-picker-clear]')?.addEventListener('click', () => finish(''));
    const chooser = isTime ? mountClock(form) : mountDates(form, field);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = chooser.value();
      if (value === null) {
        status.textContent = isTime ? '시는 0~23, 분은 0~59 사이로 입력해 주세요.' : '선택 가능한 날짜를 입력해 주세요.';
        chooser.focus();
        return;
      }
      finish(value);
    });
    dialog.showModal();
    if (isTime && !focusInput) form.querySelector('[data-minute][aria-pressed="true"]')?.focus();
    else chooser.focus();
  }

  dialog.addEventListener('close', () => {
    if (active?.isConnected && canEdit(active)) trigger?.focus({ preventScroll: true });
    trigger = active = null;
  });

  function enhance(field) {
    if (!root.contains(field) || field.hasAttribute('data-pencil-picker')) return;
    const label = field.closest('label');
    if (!label) return;
    const name = label.textContent.trim();
    const holder = document.createElement('div');
    holder.className = 'pencil-picker-field';
    label.before(holder);
    holder.append(label);
    holder.dataset.kind = field.type;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pencil-picker-trigger';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.innerHTML = icon(field.type === 'time' ? 'clock' : 'calendar', 19);
    const updateName = () => button.setAttribute('aria-label', name + (field.value ? ' · ' + field.value : ' 선택'));
    updateName();
    field.dataset.pencilPicker = '';
    field.tabIndex = -1;
    field.setAttribute('aria-hidden', 'true');
    holder.append(button);
    button.addEventListener('focus', updateName);
    button.addEventListener('click', event => open(field, button, name, event.detail === 0));
    field.addEventListener('change', updateName);
    field.addEventListener('focus', () => { if (canEdit(field)) button.focus({ preventScroll: true }); });
    field.addEventListener('invalid', event => {
      if (!canEdit(field) || !field.getClientRects().length) return;
      event.preventDefault();
      if (!dialog.open) open(field, button, name);
    });
    label.addEventListener('click', event => {
      event.preventDefault();
      if (canEdit(field)) open(field, button, name, event.detail === 0);
    });
  }
  root.querySelectorAll(fieldSelector).forEach(enhance);
  new MutationObserver(records => {
    for (const { addedNodes } of records) for (const node of addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(fieldSelector)) enhance(node);
      node.querySelectorAll(fieldSelector).forEach(enhance);
    }
  }).observe(root, { childList: true, subtree: true });
}

function mountClock(form) {
  const { hour, minute } = form.elements;
  const quick = [...form.querySelectorAll('[data-minute]')];
  const steps = [...form.querySelectorAll('[data-clock-step]')];
  function paint() {
    for (const button of quick) button.setAttribute('aria-pressed', String(minute.value !== '' && Number(minute.value) === Number(button.dataset.minute)));
    for (const button of steps) {
      const input = form.elements[button.dataset.clockField];
      button.setAttribute('aria-disabled', String(input.value !== '' && (button.dataset.clockStep === '-1'
        ? Number(input.value) <= Number(input.min) : Number(input.value) >= Number(input.max))));
    }
  }
  for (const button of quick) button.addEventListener('click', () => { minute.value = two(Number(button.dataset.minute)); paint(); });
  for (const button of steps) button.addEventListener('click', () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    const input = form.elements[button.dataset.clockField];
    input.value = two(Math.max(0, Math.min(Number(input.max), Number(input.value) + Number(button.dataset.clockStep))));
    paint();
  });
  hour.addEventListener('input', paint);
  minute.addEventListener('input', paint);
  paint();
  return {
    value: () => hour.checkValidity() && minute.checkValidity() ? two(hour.valueAsNumber) + ':' + two(minute.valueAsNumber) : null,
    focus: () => (hour.checkValidity() ? minute : hour).focus(),
  };
}

function mountDates(form, field) {
  const current = seoulDate();
  const input = form.elements.typedDate;
  const grid = form.querySelector('[data-picker-days]');
  const heading = form.querySelector('[data-month-label]');
  const arrows = [...form.querySelectorAll('[data-shift]')];
  const allowed = date => validDate(date) && (!field.min || date >= field.min) && (!field.max || date <= field.max);
  const initial = field.value || current;
  const anchor = date => field.min && date < field.min ? field.min : field.max && date > field.max ? field.max : date;
  let cursor = anchor(initial);

  function render(focus = false) {
    const [year, month] = cursor.split('-').map(Number);
    heading.textContent = `${year}년 ${month}월`;
    const previous = new Date(Date.UTC(year, month - 1, 0));
    const next = new Date(Date.UTC(year, month, 1));
    arrows[0].disabled = Boolean(field.min && asDate(previous) < field.min);
    arrows[1].disabled = Boolean(field.max && asDate(next) > field.max);
    grid.innerHTML = weekdays.map(day => `<span>${day}</span>`).join('') + calendarDates(year, month).map(date => date
      ? `<button type="button" data-picker-date="${date}" tabindex="${date === cursor ? 0 : -1}" aria-label="${date}"
        aria-pressed="${date === input.value}" ${date === current ? 'aria-current="date"' : ''} ${allowed(date) ? '' : 'disabled'}>${Number(date.slice(-2))}</button>`
      : '<span aria-hidden="true"></span>').join('');
    if (focus) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
  }
  for (const arrow of arrows) arrow.addEventListener('click', () => {
    const [year, month] = cursor.split('-').map(Number);
    cursor = anchor(asDate(new Date(Date.UTC(year, month - 1 + Number(arrow.dataset.shift), 1))));
    render(true);
  });
  grid.addEventListener('click', event => {
    const date = event.target.closest('[data-picker-date]')?.dataset.pickerDate;
    if (!allowed(date)) return;
    cursor = input.value = date;
    render(true);
  });
  grid.addEventListener('keydown', event => {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = atUtc(cursor);
    next.setUTCDate(next.getUTCDate() + delta);
    cursor = anchor(asDate(next));
    render(true);
  });
  input.addEventListener('change', () => {
    const value = readDate();
    if (value && allowed(value)) { cursor = value; render(); }
  });
  function readDate() {
    return input.value.trim().replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  }
  render();
  return {
    value: () => allowed(readDate()) ? readDate() : null,
    focus: () => (grid.querySelector('[tabindex="0"]:enabled') || input).focus(),
  };
}
