import { attachmentsFor, stopColor, themeFor, time } from './model.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const icons = {
  video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.5"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="m8 8 13 13M8 16l13-13"/>',
  follow: '<rect x="7" y="7" width="13" height="14" rx="2"/><path d="M17 3H5a2 2 0 0 0-2 2v12m8-3h5m-2.5-2.5v5"/>',
  home: '<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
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
export const point = (minute, r = radius) => {
  const angle = (minute * .25 - 90) * Math.PI / 180;
  return [center + r * Math.cos(angle), center + r * Math.sin(angle)];
};
export const sector = (start, end) => {
  const at = point(start);
  const endAt = point(end);
  const arc = end - start === 1440
    ? `A ${radius} ${radius} 0 0 1 ${point(start + 720)} A ${radius} ${radius} 0 0 1 ${at}`
    : `A ${radius} ${radius} 0 ${end - start > 720 ? 1 : 0} 1 ${endAt}`;
  return `M ${center} ${center} L ${at} ${arc} Z`;
};
const moonSun = `<g stroke="#d98d21" stroke-width="1.5" stroke-linecap="round">
<path d="M250 73q-14 14 0 26q8 6 18 1a22 22 0 1 1-18-27z" fill="#ffe38a"/>
<path d="m276 86 2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ffe38a"/>
<circle cx="263" cy="250" r="12" fill="#ffdd6e"/><path d="M259 253q4 5 8 0m-8-6v1m8-1v1m-4-19v6m0 29v6m-21-20h6m29 0h6m-35-15 4 4m21 21 4 4m0-29-4 4m-21 21-4 4" fill="none"/>
</g>`;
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

let nextDial = 0;
export function dial(stops, { selected, interactive = false, compact = false, category, editing = false, draft = null, showMedia = false, videoFrames } = {}) {
  const key = 'dial' + ++nextDial;
  const theme = themeFor(category);
  const active = stops.find(stop => stop.id === selected);
  const wedgeLabels = [];
  const wedges = stops.map((stop, i) => {
    const color = stopColor(theme, stop, i);
    const label = stop.short || stop.title;
    const arc = sector(stop.start, stop.end);
    const mid = (stop.start + stop.end) / 2;
    const span = stop.end - stop.start;
    const media = showMedia ? attachmentsFor(stop) : [];
    const first = media[0];
    const inStory = Boolean(first && !editing);
    const [x, y] = point(mid, inStory ? 62 : 113);
    const short = span < (inStory ? 60 : 34) ? '' : Array.from(label).slice(0, inStory ? 4 : 5).join('');
    const detail = !inStory && stop.doodle && span >= 90;
    const a11y = interactive ? ` data-stop="${escape(stop.id)}" role="button" tabindex="0" aria-pressed="${selected === stop.id}" aria-label="${escape(time(stop.start) + ' ' + stop.title)}"` : '';
    if (!compact && short) {
      wedgeLabels.push(`<g class="wedge-label" transform="translate(${x} ${y})"><text y="${detail ? -6 : 6}">${escape(short)}</text>${detail ? `<g transform="translate(-11 0)">${doodle(stop.doodle, 22)}</g>` : ''}</g>`);
    }
    if (!compact && stop.doodle && !detail && !inStory) {
      const [stickerX, stickerY] = point(mid, 74);
      wedgeLabels.push(`<g class="wedge-label" transform="translate(${stickerX - 8} ${stickerY - 8})">${doodle(stop.doodle, 16)}</g>`);
    }
    let thumbnail = '';
    if (first) {
      const hasVideo = media.some(item => item.type.startsWith('video/'));
      const image = first.type.startsWith('video/') ? videoFrames?.get(first.url) : first.url;
      const size = editing ? 22 : Math.min(62, Math.max(32, 22 + span * .22));
      const [mx, my] = point(mid, editing ? 72 : 109);
      const frame = key + '-photo-' + i;
      const clip = `<clipPath id="${frame}-slice"><path d="${arc}"/></clipPath>
        <clipPath id="${frame}"><rect x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="${editing ? 11 : 9}"/></clipPath>`;
      const picture = image
        ? `<image href="${escape(image)}" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${frame})"/>`
        : `<g transform="translate(-8 -8)">${icon('play', 16)}</g>`;
      const badge = hasVideo && image && !editing
        ? `<circle r="9" fill="#30241b" fill-opacity=".82"/><path d="M-3-4v8l7-4z" fill="#fffaf1"/>` : '';
      thumbnail = `${clip}<g class="dial-media" clip-path="url(#${frame}-slice)"><g transform="translate(${mx} ${my})">
        <rect class="dial-media-frame" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" rx="${editing ? 11 : 9}"/>
        ${picture}${badge}</g></g>`;
    }
    return `<g${a11y} class="wedge${selected === stop.id ? ' selected' : ''}">
      <path d="${arc}" fill="${color}" fill-opacity=".80" stroke="${color}" stroke-width="2"/>
      <path d="${arc}" fill="url(#${key}-crayon)" class="marks"/>${thumbnail}</g>`;
  }).join('');
  const stamps = category === 'date' ? moonSun : theme.stickers.map((name, i) =>
    `<g transform="translate(${i ? '247 232' : '233 86'}) rotate(${i ? 8 : -12} 16 16)">${doodle(name, 34)}</g>`).join('');
  const ticks = compact ? '' : Array.from({length: 24}, (_, i) => {
    const at = point(i * 60, i % 6 ? 140 : 143);
    const end = point(i * 60, i % 6 ? 145 : 153);
    const [x, y] = point(i * 60, 166);
    return `<path d="M ${at} L ${end}" stroke="#46362c" stroke-width="${i % 6 ? .8 : 2.3}" opacity="${i % 6 ? .48 : 1}"/>${i % 6 && !editing ? '' : `<text class="hour${i % 6 ? ' minor' : ''}" x="${x}" y="${y + 5}">${String(i).padStart(2, '0')}</text>`}`;
  }).join('');
  const position = active && (active.start + active.end) / 2;
  const pointer = active && !editing ? `<g class="dial-pointer" transform="rotate(${position * .25} 180 180)">
    <path d="M176 180V140l4-10 4 10v40Z" fill="#ffcf40" stroke="#4c3426" stroke-width="2"/>
    <path d="M180 173v-31" stroke="#e78b34" stroke-width="1.5"/>
    <g transform="translate(180 139) scale(.65)">${hand}</g>
  </g>` : '';
  const draftArc = draft ? `<path class="dial-draft${draft.invalid ? ' invalid' : ''}" d="${sector(draft.start, draft.end)}"/>` : '';
  const handles = active && editing ? ['start', 'end'].map((edge, index) => {
    const [x, y] = point(active[edge], 118 + 24 * index);
    return `<circle class="dial-handle" data-edge="${edge}" data-stop-id="${escape(active.id)}" cx="${x}" cy="${y}" r="11"/>`;
  }).join('') : '';
  return `<svg class="dial${compact ? ' mini-dial' : ''}" viewBox="${compact ? '29 29 302 302' : '0 0 360 360'}" xmlns="http://www.w3.org/2000/svg" ${interactive ? 'role="group" aria-label="24시간 원형 시간표"' : 'aria-hidden="true"'}>
    <defs><pattern id="${key}-crayon" width="22" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)">
    <path d="M-2 1q12-2 26 .3M-2 4q11 1 25-.5M-2 8 24 7.4M0 11l20 .5M1 13h12" stroke="#fffdf5" stroke-opacity=".64" stroke-width=".8" fill="none"/>
    <path d="M0 6h15m-8 6 14-1" stroke="#735546" stroke-opacity=".22" stroke-width=".65"/></pattern></defs>
    <circle cx="180" cy="180" r="${radius}" fill="#dce9f4" stroke="#7399c1" stroke-width="1.6"/>
    <circle cx="180" cy="180" r="${radius}" fill="url(#${key}-crayon)"/>${compact ? '' : stamps}${wedges}${ticks}${wedgeLabels.join('')}${pointer}${draftArc}${handles}
    <circle class="dial-pin" cx="180" cy="180" r="${compact ? 7 : 9}" fill="#f3a7bf" stroke="#50382f" stroke-width="1.8"/>
    <path class="dial-pin" d="M176 177l7-2m-6 6 7-2" stroke="#fff4e9" stroke-width="1.2"/>
  </svg>`;
}
