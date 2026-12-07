import { DAY_MINUTES } from './model.js';

const STEP = 15;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const snap = minute => Math.round(minute / STEP) * STEP;
const full = { start: 0, end: DAY_MINUTES };
// 원 한 바퀴(span) 안에서 두 시각의 가장 가까운 차이.
const around = (minute, base, span = DAY_MINUTES) => ((minute - base + span * 1.5) % span) - span / 2;

export function drawRange(anchor, travel, original, edge, range = full) {
  const extent = clamp(snap(anchor + travel), range.start, range.end);
  if (!original) {
    const first = clamp(snap(anchor), range.start, range.end);
    return { start: Math.min(first, extent), end: Math.max(first, extent) };
  }
  const minimum = Math.min(STEP, original.end - original.start);
  if (edge === 'start') return { start: Math.min(extent, original.end - minimum), end: original.end };
  return { start: original.start, end: Math.max(extent, original.start + minimum) };
}

export function overlaps(stops, { start, end }, excluded) {
  return stops.some(stop => stop.id !== excluded && start < stop.end && stop.start < end);
}

function nearEdge(stops, minute, range) {
  const span = range.end - range.start;
  let closest = null;
  let distance = Math.max(4, 12 * span / DAY_MINUTES);
  for (const stop of stops) for (const edge of ['start', 'end']) {
    const gap = Math.abs(around(stop[edge], minute, span));
    if (gap < distance) {
      closest = { stop, edge };
      distance = gap;
    }
  }
  return closest;
}

export function mountDialEditor(element, actions) {
  let gesture;
  let suppressClick = false;

  const locate = event => {
    const svg = element.querySelector('svg.dial');
    const transform = svg?.getScreenCTM();
    if (!transform) return null;
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    const x = local.x - 180, y = local.y - 180;
    const angle = (Math.atan2(y, x) * 180 / Math.PI + 450) % 360;
    const range = actions.range?.() || full;
    return { minute: range.start + angle / 360 * (range.end - range.start), radius: Math.hypot(x, y) };
  };

  element.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (gesture || event.button !== 0 || !event.isPrimary || !actions.enabled()) return;
    const location = locate(event);
    const handle = event.target.closest('[data-edge]');
    if (!location || (!handle && (location.radius < 25 || location.radius > 150))) return;
    const stops = actions.stops();
    const nearby = !handle && location.radius >= 106 ? nearEdge(stops, location.minute, actions.range?.() || full) : null;
    const original = handle ? stops.find(stop => stop.id === handle.dataset.stopId) : nearby?.stop;
    const edge = original && (handle?.dataset.edge || nearby.edge);
    const hit = stops.find(stop => stop.start <= location.minute && location.minute < stop.end);
    const anchor = edge ? original[edge] : location.minute;
    gesture = { id: event.pointerId, original, edge, anchor, hit, last: location.minute, travel: 0,
      x: event.clientX, y: event.clientY, moved: false, draft: null };
    element.setPointerCapture(event.pointerId);
  });

  element.addEventListener('pointermove', event => {
    const current = gesture;
    if (current?.id !== event.pointerId) return;
    const located = locate(event);
    if (!located || located.radius < 20) return;
    const range = actions.range?.() || full;
    current.travel += around(located.minute, current.last, range.end - range.start);
    current.last = located.minute;
    if (Math.hypot(current.x - event.clientX, current.y - event.clientY) >= 5) current.moved = true;
    if (!current.moved || (current.hit && !current.edge)) return;
    const drawn = drawRange(current.anchor, current.travel, current.original, current.edge, range);
    const invalid = overlaps(actions.stops(), drawn, current.original?.id);
    const next = drawn.start < drawn.end ? { ...drawn, invalid, stopId: current.original?.id } : null;
    if (next?.start === current.draft?.start && next?.end === current.draft?.end) return;
    current.draft = next;
    actions.preview(next);
  });

  function finish(event, commit) {
    const current = gesture;
    if (current?.id !== event.pointerId) return;
    gesture = null;
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    actions.preview(null);
    if (!commit) return;
    suppressClick = true;
    if (current.draft?.invalid) actions.reject();
    else if (current.draft) actions.commit(current.draft, current.original?.id);
    else if (!current.moved && (current.hit || current.original)) actions.select((current.hit || current.original).id);
  }

  element.addEventListener('pointerup', event => finish(event, true));
  element.addEventListener('pointercancel', event => finish(event, false));
  element.addEventListener('lostpointercapture', event => finish(event, false));
  element.addEventListener('click', event => {
    if (suppressClick) { suppressClick = false; return; }
    const stop = event.target.closest('[data-stop]');
    if (stop && actions.enabled()) actions.select(stop.dataset.stop);
  });
  element.addEventListener('keydown', event => {
    const stop = event.target.closest('[data-stop]');
    if (!stop || !['Enter', ' '].includes(event.key) || !actions.enabled()) return;
    event.preventDefault();
    actions.select(stop.dataset.stop);
  });
}
