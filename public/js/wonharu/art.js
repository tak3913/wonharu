import { DAY_MINUTES, rangeOf, representativeMedia, stopColor, themeFor, time, transitLabel } from './model.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const icons = {
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.5"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 13 13M8 16l13-13"/>',
  follow: '<rect x="7" y="7" width="13" height="14" rx="2"/><path d="M17 3H5a2 2 0 0 0-2 2v12m8-3h5m-2.5-2.5v5"/>',
  home: '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-9 8h3m4 0h3"/>',
  box: '<path d="m3 8 3-4h12l3 4v11H3zm0 0h18m-11 4h4"/>',
  pencil: '<path fill="#f8ca33" d="m4 16 11-12q2-2 4 0l1 1q2 2 0 4L9 20z"/><path fill="#ffebc8" d="m4 16-1 6 6-2z"/><path d="m14 5 5 5"/>',
  heart: '<path d="M12 21C8 17 2 13 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 5-6 9-10 13Z"/>',
  play: '<path d="M6 3v18l15-9z"/>',
  pause: '<path d="M8 4v16m8-16v16"/>',
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m9 11 6-4m-6 6 6 4"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  pin: '<path d="M12 22s7-8 7-13A7 7 0 0 0 5 9c0 5 7 13 7 13Z"/><circle cx="12" cy="9" r="2.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="8" r="1.2"/>',
};
export const icon = (name, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;


const center = 180;
const radius = 146;
const polar = (angle, r = radius) => {
  const radians = (angle - 90) * Math.PI / 180;
  return [center + r * Math.cos(radians), center + r * Math.sin(radians)];
};
const wedge = (from, to) => {
  const at = polar(from);
  const sweep = to - from;
  const arc = sweep >= 359.99
    ? `A ${radius} ${radius} 0 0 1 ${polar(from + 180)} A ${radius} ${radius} 0 0 1 ${at}`
    : `A ${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${polar(to)}`;
  return `M ${center} ${center} L ${at} ${arc} Z`;
};
// 원의 범위(range)에 따라 분 → 각도. 범위가 없으면 0시~24시 한 바퀴.
export const scale = (range = { start: 0, end: DAY_MINUTES }) => {
  const span = range.end - range.start;
  return minute => (minute - range.start) / span * 360;
};
export const point = (minute, r = radius) => polar(minute * .25, r);
export const sector = (start, end) => wedge(start * .25, end * .25);

const moon = `<g stroke="#d98d21" stroke-width="1.5" stroke-linecap="round" transform="translate(-262 -86)">
<path d="M250 73q-14 14 0 26q8 6 18 1a22 22 0 1 1-18-27z" fill="#ffe38a"/>
<path d="m276 86 2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ffe38a"/></g>`;
const sun = `<g stroke="#d98d21" stroke-width="1.5" stroke-linecap="round" transform="translate(-263 -250)">
<circle cx="263" cy="250" r="12" fill="#ffdd6e"/><path d="M259 253q4 5 8 0m-8-6v1m8-1v1m-4-19v6m0 29v6m-21-20h6m29 0h6m-35-15 4 4m21 21 4 4m0-29-4 4m-21 21-4 4" fill="none"/></g>`;
const hand = `<path d="M-5 6V-11l-3 2c-3 2-5-1-3-4l8-9c2-2 5-1 5 2v10l2-2c2-2 6 0 5 3 2-1 5 1 4 4 3 0 4 2 3 5l-3 7c-1 2-3 3-5 3H-1q-3 0-4-4Z" fill="#fffdf5" stroke="#392719" stroke-width="2.1" stroke-linejoin="round"/><path d="M2-10v5m7-4-1 5m5-1-1 3" fill="none" stroke="#392719" stroke-width="1.4"/>`;

export const doodle = (name, size = 28) => {
  const art = {
    paw: '<g fill="#cc9864"><ellipse cx="7" cy="12" rx="3.4" ry="4.6" transform="rotate(-28 7 12)"/><ellipse cx="13" cy="7.5" rx="3.4" ry="4.7" transform="rotate(-12 13 7.5)"/><ellipse cx="20" cy="8" rx="3.3" ry="4.6" transform="rotate(14 20 8)"/><ellipse cx="26" cy="13" rx="3.2" ry="4.3" transform="rotate(27 26 13)"/><path d="M7 24q0-3 5-7 4-5 8 0 6 4 6 7 0 5-5 4l-5-2-5 2q-4 1-4-4Z"/></g>',
    heart: '<path fill="#f4a4bd" d="M16 28C7 20 2 17 3 10a7 7 0 0 1 13-2 7 7 0 0 1 13 2c1 7-4 10-13 18Z"/>',
    spark: '<path fill="#f6d36e" d="m16 2 3 10 10 4-10 3-3 11-3-11-10-3 10-4z"/>',
    gallery: '<path fill="#fff3b0" d="M3 3h26v24H3z"/><path fill="#8cc187" d="m3 22 9-8 6 5 5-4 6 6v6H3z"/><circle cx="21" cy="10" r="3" fill="#ffc839"/>',
    coffee: '<path fill="#fff7e3" d="M5 13h18v10q-1 6-9 6t-9-6zM23 15q11-1 6 6l-6 2"/><ellipse cx="14" cy="13" rx="9" ry="2.5" fill="#8b5631"/><path d="M10 8q-2-2 0-4m5 4q-2-2 0-5m5 5q-2-2 0-5" fill="none"/>',
    leaf: '<path fill="#a0ce73" d="M16 23Q3 23 3 9q13 0 13 14Zm0-3Q16 4 29 4q0 15-13 16Z"/><path fill="none" d="M16 30v-9l7-10m-7 12-8-8"/>',
    dinner: '<ellipse cx="16" cy="18" rx="14" ry="9" fill="#fff8e3"/><ellipse cx="16" cy="18" rx="9" ry="5" fill="#d59050"/><path d="m12 20 3-4m2 5 3-4" fill="none"/><path fill="#87b56f" d="m22 14 1-5 5 2-1 5Z"/>',
  }[name];
  return art ? `<svg width="${size}" height="${size}" viewBox="0 0 32 32" stroke="#503626" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art}</svg>` : '';
};


// 같은 시각이 원 안에 있으면 그 자리(자정을 넘는 원은 다음 날 시각도 본다).
const within = (range, minute) => [minute, minute + DAY_MINUTES].find(value => value >= range.start && value <= range.end);
const hourLabel = minute => String(Math.floor((minute % DAY_MINUTES) / 60)).padStart(2, '0');

function wedgeBounds(start, end) {
  const candidates = [[center, center], polar(start, radius), polar(end, radius)];
  for (let cardinal = Math.ceil(start / 90) * 90; cardinal < end; cardinal += 90) candidates.push(polar(cardinal, radius));
  const xs = candidates.map(([x]) => x);
  const ys = candidates.map(([, y]) => y);
  const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
  return { x, y, width: Math.ceil(Math.max(...xs)) - x, height: Math.ceil(Math.max(...ys)) - y };
}

let nextDial = 0;
export function dial(stops, { selected, interactive = false, compact = false, category, editing = false, draft = null, showMedia = false, videoFrames, photoSources, range: given } = {}) {
  const key = 'dial' + ++nextDial;
  const theme = themeFor(category);
  const range = rangeOf({ range: given });
  const span = range.end - range.start;
  const full = span === DAY_MINUTES;
  const angle = scale(range);
  const at = (minute, r) => polar(angle(minute), r);
  const arc = (start, end) => wedge(angle(start), angle(end));
  const active = stops.find(stop => stop.id === selected);
  const wedgeLabels = [];
  const ordered = [...stops].sort((a, b) => a.start - b.start);
  const wedges = stops.map((stop, i) => {
    const color = stopColor(theme, stop, i);
    const label = stop.short || stop.title;
    const path = arc(stop.start, stop.end);
    const mid = (stop.start + stop.end) / 2;
    const degrees = angle(stop.end) - angle(stop.start);
    const media = showMedia ? representativeMedia(stop) : null;
    const video = media?.type.startsWith('video/');
    const image = video ? videoFrames?.get(media.url) : photoSources ? photoSources.get(media?.url) : media?.url;
    const [x, y] = at(mid, 108);
    const short = degrees < (image ? 11 : 8.5) ? '' : Array.from(label).slice(0, image ? 4 : 5).join('');
    const sticker = stop.doodle && degrees >= 22.5;
    const titlePosition = sticker && !image ? -6 : 5;
    const a11y = interactive ? ` data-stop="${escape(stop.id)}" role="button" tabindex="0" aria-pressed="${selected === stop.id}" aria-label="${escape(time(stop.start) + '–' + time(stop.end) + ' ' + stop.title)}"` : '';
    if (!compact && short) {
      const labelWidth = Array.from(short).length * 16 + 10;
      const backing = image ? `<rect x="${-labelWidth / 2}" y="-16" width="${labelWidth}" height="26" rx="7" fill="#fffaf0" fill-opacity=".93"/>` : '';
      wedgeLabels.push(`<g class="wedge-label" transform="translate(${x} ${y})">${backing}<text y="${titlePosition}">${escape(short)}</text>
        ${sticker && !image ? `<g transform="translate(-11 0)">${doodle(stop.doodle, 22)}</g>` : ''}</g>`);
    }
    if (!compact && stop.doodle && (!sticker || image) && (!image || degrees >= 20)) {
      const [stickerX, stickerY] = at(mid, 74);
      wedgeLabels.push(`<g class="wedge-label" transform="translate(${stickerX - 8} ${stickerY - 8})">
        ${image ? '<circle cx="8" cy="8" r="10" fill="#fffaf0" fill-opacity=".92"/>' : ''}${doodle(stop.doodle, 16)}</g>`);
    }
    let thumbnail = '';
    if (image) {
      const frame = key + '-photo-' + i;
      const box = wedgeBounds(angle(stop.start), angle(stop.end));
      thumbnail = `<clipPath id="${frame}"><path d="${path}"/></clipPath>
        <image class="dial-media" href="${escape(image)}" x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}"
          preserveAspectRatio="xMidYMid slice" clip-path="url(#${frame})" pointer-events="none"/>`;
    }
    return `<g${a11y} class="wedge${selected === stop.id ? ' selected' : ''}">
      <path d="${path}" fill="${color}" fill-opacity=".85"/>
      <path d="${path}" fill="url(#${key}-crayon)" class="marks"/>${thumbnail}
      <path class="wedge-edge" d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" pointer-events="none"/></g>`;
  }).join('');

  // 칸 사이 빈 시간은 이동 구간: 원 바깥에 점선, 뒤 칸에 적힌 이동 수단이 있으면 작은 글씨.
  const gaps = compact ? '' : ordered.slice(1).map((stop, i) => {
    const before = ordered[i];
    if (stop.start <= before.end) return '';
    const from = angle(before.end), to = angle(stop.start);
    const r = 153;
    const [sx, sy] = polar(from, r), [ex, ey] = polar(to, r);
    const label = !editing && stop.transit ? transitLabel(stop.transit) : '';
    const [lx, ly] = polar((from + to) / 2, 176);
    return `<g class="dial-gap"><path d="M ${sx} ${sy} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${ex} ${ey}"/>${label && to - from >= 6 ? `<text class="gap-label" x="${lx}" y="${ly + 4}">${escape(label)}</text>` : ''}</g>`;
  }).join('');

  let stamps = '';
  if (!compact) {
    if (category === 'date') {
      const sunAt = within(range, 720), moonAt = within(range, 1260) ?? within(range, 0);
      if (sunAt !== undefined) { const [x, y] = at(sunAt, 92); stamps += `<g transform="translate(${x} ${y})">${sun}</g>`; }
      if (moonAt !== undefined && Math.abs(angle(moonAt) - angle(sunAt ?? -9999)) > 40) { const [x, y] = at(moonAt, 96); stamps += `<g transform="translate(${x} ${y})">${moon}</g>`; }
    } else {
      stamps = theme.stickers.map((name, i) => `<g transform="translate(${i ? '247 232' : '233 86'}) rotate(${i ? 8 : -12} 16 16)">${doodle(name, 34)}</g>`).join('');
    }
  }

  // 시간 눈금: 범위가 짧을수록 촘촘하게 숫자를 쓴다. 그릴 때는 정시마다 숫자.
  const every = editing ? 60 : full ? 360 : span <= 480 ? 60 : span <= 900 ? 120 : 180;
  let ticks = '';
  if (!compact) {
    for (let minute = Math.ceil(range.start / 60) * 60; minute <= range.end; minute += 60) {
      if (!full && minute === range.end) continue;
      const major = (minute - range.start) % every === 0 || (full && minute % 360 === 0);
      const a = angle(minute);
      const [x1, y1] = polar(a, major ? 143 : 140), [x2, y2] = polar(a, major ? 153 : 145);
      const [x, y] = polar(a, 166);
      const labelled = !full && minute === range.start ? false : major || editing;
      ticks += `<path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="#46362c" stroke-width="${major ? 2.3 : .8}" opacity="${major ? 1 : .48}"/>${labelled ? `<text class="hour${major ? '' : ' minor'}" x="${x}" y="${y + 5}">${hourLabel(minute)}</text>` : ''}`;
    }
    if (!full) {
      const [x1, y1] = polar(0, 138), [x2, y2] = polar(0, 158);
      ticks += `<path class="range-seam" d="M ${x1} ${y1} L ${x2} ${y2}"/>
        <text class="range-mark end" x="${center - 7}" y="18">${time(range.end)} ${!editing && stops.at(-1)?.end !== range.end ? '눈금 끝' : '끝'}</text>
        <text class="range-mark start" x="${center + 7}" y="18">${time(range.start)} 시작</text>`;
    }
  }
  const position = active && angle((active.start + active.end) / 2);
  const pointer = active && !editing ? `<g class="dial-pointer" transform="rotate(${position} 180 180)">
    <path d="M176 180V140l4-10 4 10v40Z" fill="#ffcf40" stroke="#4c3426" stroke-width="2"/>
    <path d="M180 173v-31" stroke="#e78b34" stroke-width="1.5"/>
    <g transform="translate(180 139) scale(.65)">${hand}</g>
  </g>` : '';
  const draftArc = draft ? `<path class="dial-draft${draft.invalid ? ' invalid' : draft.stopId ? ' resizing' : ''}" d="${arc(draft.start, draft.end)}"/>` : '';
  const handles = active && editing ? ['start', 'end'].map((edge, index) => {
    const [x, y] = at(active[edge], 118 + 24 * index);
    return `<circle class="dial-handle" data-edge="${edge}" data-stop-id="${escape(active.id)}" cx="${x}" cy="${y}" r="11"/>`;
  }).join('') : '';
  return `<svg class="dial${compact ? ' mini-dial' : ''}${full ? '' : ' ranged'}" viewBox="${compact ? '29 29 302 302' : '-8 -8 376 376'}" xmlns="http://www.w3.org/2000/svg" ${interactive ? `role="group" aria-label="${escape(time(range.start) + '부터 ' + time(range.end) + '까지 원형 시간표')}"` : 'aria-hidden="true"'}>
    <defs>
    <pattern id="${key}-crayon" width="48" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)">
      <path d="M-3 2q16-3 29 0m4-1 21 .8M-3 5q25 2 54-1M1 9l20 1m4 1 20-2M-3 14q21-2 45 0M7 18q18-2 44 0M-3 22l26 1m7 0 20-2M7 26l35-1" fill="none" stroke="#fff9e7" stroke-opacity=".53" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M1 3l10 .3m24 1 12-1M-2 8l38-1M6 12q14-1 31 0m-5 4 14-1M1 20l31-1m-9 7 25 1" fill="none" stroke="#715143" stroke-opacity=".23" stroke-width=".52" stroke-linecap="round"/>
      <path d="M-2 11l15 1m7-7 17 .3M3 16l22-.6m9 4 16-.7M-3 25l23-1" fill="none" stroke="#fffdf3" stroke-opacity=".75" stroke-width=".55"/>
    </pattern>
    <pattern id="${key}-sky" width="49" height="27" patternUnits="userSpaceOnUse" patternTransform="rotate(-39)">
      <path d="M-4 1q19-2 43 0m1 1 10-.4M2 7q19-1 31 .4m6 .2 12-1M-3 12l48 1M10 18q20 1 43-1M-3 23l28-.5m6 0 16-.5" fill="none" stroke="#769ed1" stroke-opacity=".42" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M4 4l23-.4m8 .4 12-.5M-3 10l17 .2m8 5 22 .8M3 20l30-1m4 7 13-.5M-3 26 18 25" fill="none" stroke="#83aadb" stroke-opacity=".41" stroke-width=".68" stroke-linecap="round"/>
    </pattern>
    </defs>
    <circle cx="180" cy="180" r="${radius}" fill="#e4edf5" stroke="#6c95c2" stroke-width="1.65"/>
    <circle cx="180" cy="180" r="${radius}" fill="url(#${key}-sky)"/>${stamps}${wedges}${gaps}${ticks}${wedgeLabels.join('')}${pointer}${draftArc}${handles}
    <circle class="dial-pin" cx="180" cy="180" r="${compact ? 7 : 9}" fill="#f3a7bf" stroke="#50382f" stroke-width="1.8"/>
    <path class="dial-pin" d="M176 177l7-2m-6 6 7-2" stroke="#fff4e9" stroke-width="1.2"/>
  </svg>`;
}
