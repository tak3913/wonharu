import { $, dateRange, escape } from './util.js';
import { track } from './track.js';

const PAGE = 12;
const priceLabel = { free: ['무료', 'free'], paid: ['유료', 'paid'] };
let events = [], hoods = [], hood = '', shown = PAGE;

function card(item) {
  const label = hoods.find(entry => entry.id === item.hood)?.label;
  const [price, priceClass] = priceLabel[item.price] || ['요금 확인', 'unknown'];
  const title = item.href ? `<a href="${escape(item.href)}" data-event-link>${escape(item.title)}</a>` : escape(item.title);
  return `<article class="sl-event-card" data-event-id="${escape(item.id)}">
  <img src="${escape(item.image || '/assets/daylog/photo-fallback.svg')}" alt="" width="88" height="118" loading="lazy" decoding="async" referrerpolicy="no-referrer">
  <div class="sl-event-body"><p class="sl-event-tags">${label ? `<span class="sl-chip">${escape(label)}</span>` : ''}<span class="sl-price ${priceClass}">${price}</span></p>
  <h3>${title}</h3><p class="sl-event-when">${escape(dateRange(item.startDate, item.endDate))}${item.time ? ` · ${escape(item.time)}` : ''}</p>
  <p class="sl-event-where">${escape(item.venue)}</p>${item.credit ? `<p class="sl-event-credit">정보·포스터: ${escape(item.credit)}</p>` : ''}
  ${item.courseCount ? `<button type="button" class="sl-course-toggle" aria-expanded="false" data-courses="${escape(item.id)}">이 행사로 만든 코스 ${item.courseCount}개</button>
  <ul class="sl-event-courses" hidden>${item.courses.map(course => `<li><a href="/courses/${escape(course.slug)}?from=event"><strong>${escape(course.title)}</strong><small>${escape(course.summary)}</small></a></li>`).join('')}</ul>`
    : '<p class="sl-no-course">이 행사로 만든 코스 0개</p>'}</div></article>`;
}

function render() {
  const list = $('#sl-events');
  const matching = events.filter(item => !hood || item.hood === hood);
  list.removeAttribute('aria-busy');
  list.innerHTML = matching.length ? matching.slice(0, shown).map(card).join('')
    : `<div class="sl-empty"><p>${hood ? `이번 주 ${escape(hoods.find(entry => entry.id === hood)?.label)} 행사를 아직 찾지 못했어요.` : '이번 주 서울 행사를 아직 찾지 못했어요.'}</p>${hood ? '<button type="button" class="button secondary" data-hood-reset>전체 동네 보기</button>' : ''}</div>`;
  $('#sl-more').hidden = matching.length <= shown;
  for (const item of document.querySelectorAll('.sl-permanent li')) item.hidden = Boolean(hood) && item.dataset.hood !== hood;
}

function select(value) {
  hood = value; shown = PAGE;
  for (const button of document.querySelectorAll('[data-hood]')) button.setAttribute('aria-pressed', String(button.dataset.hood === hood));
  render();
}

export async function mountHome() {
  const list = $('#sl-events');
  document.querySelector('.sl-hoods').addEventListener('click', event => { const button = event.target.closest('[data-hood]'); if (button) select(button.dataset.hood); });
  $('#sl-more').addEventListener('click', () => { shown += PAGE; render(); });
  list.addEventListener('click', event => {
    if (event.target.closest('[data-hood-reset]')) return select('');
    const toggle = event.target.closest('[data-courses]');
    const cardElement = event.target.closest('[data-event-id]');
    if (!cardElement) return;
    const item = events.find(entry => entry.id === cardElement.dataset.eventId);
    if (toggle) {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.nextElementSibling.hidden = !open;
      if (open) track('event_view', { eventId: item.id, neighborhood: item.hood || null });
    } else if (event.target.closest('[data-event-link]')) track('event_view', { eventId: item.id, neighborhood: item.hood || null });
  });
  try {
    const response = await fetch('/api/sailro/weekend');
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    ({ events, neighborhoods: hoods } = data);
    render();
    if (data.partial && events.length) list.insertAdjacentHTML('beforeend', '<p class="sl-hint">일부 행사 정보를 불러오지 못했어요. 잠시 뒤 새로고침하면 더 보일 수 있어요.</p>');
  } catch {
    list.removeAttribute('aria-busy');
    list.innerHTML = '<div class="sl-empty"><p>이번 주 행사를 불러오지 못했어요.</p><button type="button" class="button secondary" onclick="location.reload()">다시 불러오기</button></div>';
  }
}
