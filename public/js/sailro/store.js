// 내 일정 저장소. 로그인 없이 이 브라우저(localStorage)에만 저장한다.
// { [slug]: { course, date|null, savedAt, trip?: { startedAt, checks: { [order]: { at, photo } }, completedAt }, survey?: { answer, memo, at } } }
const KEY = 'sailro:plans:v1';
export function readPlans() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
function write(plans) {
  try { localStorage.setItem(KEY, JSON.stringify(plans)); return true; } catch { return false; }
}
export const getPlan = slug => readPlans()[slug] || null;
export function updatePlan(slug, change) {
  const plans = readPlans();
  const next = change(plans[slug] ? structuredClone(plans[slug]) : null);
  if (next === null) delete plans[slug]; else plans[slug] = next;
  return write(plans) ? next : undefined;
}
export function savePlan(course, date) {
  return updatePlan(course.slug, plan => ({ ...(plan || {}), course, date: date ?? plan?.date ?? null, savedAt: plan?.savedAt || new Date().toISOString() }));
}
export const activeTrip = () => Object.values(readPlans()).find(plan => plan.trip?.startedAt && !plan.trip.completedAt) || null;
export const photoKey = (slug, order) => `sailro:photo:${slug}:${order}`;
export function readPhoto(slug, order) { try { return localStorage.getItem(photoKey(slug, order)); } catch { return null; } }
export function writePhoto(slug, order, dataUrl) { try { localStorage.setItem(photoKey(slug, order), dataUrl); return true; } catch { return false; } }
export function removePlan(slug) {
  const plan = getPlan(slug);
  for (const stop of plan?.course?.stops || []) { try { localStorage.removeItem(photoKey(slug, stop.order)); } catch { /* ignore */ } }
  updatePlan(slug, () => null);
}
