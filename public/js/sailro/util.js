// 세일로 검증 화면 공용 함수
export const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export const $ = selector => document.querySelector(selector);
const weekday = ['일', '월', '화', '수', '목', '금', '토'];
export const shortDate = value => { const date = new Date(value + 'T00:00:00Z'); return `${date.getUTCMonth() + 1}.${date.getUTCDate()}(${weekday[date.getUTCDay()]})`; };
export const dateRange = (start, end) => start === end ? shortDate(start) : `${shortDate(start)} ~ ${shortDate(end)}`;
// ?now=YYYY-MM-DD 로 '오늘'을 바꿔 다음 날 설문 등을 시험할 수 있다(그 브라우저 화면에만 영향).
export function today() {
  const forced = new URLSearchParams(location.search).get('now');
  if (/^\d{4}-\d{2}-\d{2}$/.test(forced || '')) return forced;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
}
export const addDays = (date, days) => new Date(new Date(date + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10);
export function toast(message) {
  const target = document.getElementById('day-toast');
  if (!target) return;
  target.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { target.textContent = ''; }, 3600);
}
