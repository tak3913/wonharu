// 익명 행동 기록. 개인을 알아볼 수 있는 정보는 보내지 않고, 브라우저마다 만든 무작위 ID만 쓴다.
const KEY = 'sailro:aid';
export function anonymousId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(KEY, id); }
    return id;
  } catch { return 'no-storage'; }
}
export function track(name, props = {}) {
  const body = JSON.stringify({ name, anonId: anonymousId(), props, path: location.pathname });
  try {
    if (navigator.sendBeacon?.('/api/sailro/track', new Blob([body], { type: 'application/json' }))) return;
  } catch { /* fall back to fetch */ }
  fetch('/api/sailro/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
