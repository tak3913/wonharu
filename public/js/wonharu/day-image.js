import { representativeMedia } from './model.js';
import { videoThumbnail } from './thumbnail.js';
import { dial, escape } from './art.js';

const width = 1080;
const height = 1920;
const font = '"Gaegu", system-ui, sans-serif';

function loadImage(url, cors = false) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function posterForExport(media, signal) {
  if (media.type.startsWith('video/')) return videoThumbnail(media.url, signal, 480);
  const image = await loadImage(media.url, true);
  const factor = Math.min(1, 520 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', .88);
}

function textLines(ctx, text, maxWidth) {
  const lines = [''];
  for (const char of text) {
    if (ctx.measureText(lines.at(-1) + char).width > maxWidth && lines.at(-1)) lines.push('');
    lines[lines.length - 1] += char;
  }
  return lines;
}

function cropCover(ctx, image, x, y, w, h) {
  const factor = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / factor, sh = h / factor;
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

export function mountDayImage(host, day) {
  const modal = document.createElement('dialog');
  modal.className = 'share-box day-image-dialog';
  modal.setAttribute('aria-labelledby', 'day-image-title');
  const places = [...new Set(day.stops.map(stop => stop.place?.trim()).filter(Boolean))];
  modal.innerHTML = `<form method="dialog">
    <button class="plain icon-button" value="close" aria-label="닫기">×</button>
    <h2 id="day-image-title">원형표 이미지 미리보기</h2>
    <p>${escape(day.title)}</p>
    ${places.length ? `<p class="day-image-places">${escape(places.join(' · '))}</p>` : ''}
    ${day.cover ? '<label class="day-image-choice"><input type="checkbox" data-image-cover> 대표 사진 포함</label>' : ''}
    <canvas width="${width}" height="${height}" aria-label="9:16 원형표 저장 이미지"></canvas>
    <p role="status"></p>
    <button class="crayon" type="button" data-download-image disabled>9:16 PNG 저장</button>
  </form>`;
  host.append(modal);
  const canvas = modal.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const include = modal.querySelector('[data-image-cover]');
  const save = modal.querySelector('[data-download-image]');
  const status = modal.querySelector('[role=status]');
  let generation = 0, wheel, cover;
  const controller = new AbortController();

  async function draw() {
    const attempt = ++generation;
    save.disabled = true;
    status.textContent = '미리보기를 만들고 있어요…';
    try {
      await document.fonts.ready;
      if (!wheel) {
        const photoSources = new Map(), videoFrames = new Map();
        await Promise.allSettled(day.stops.map(representativeMedia).filter(media => media?.url).map(async media => {
          const frame = await posterForExport(media, controller.signal);
          if (frame) (media.type.startsWith('video/') ? videoFrames : photoSources).set(media.url, frame);
        }));
        const svg = dial(day.stops, { category: day.category, range: day.range, showMedia: true, photoSources, videoFrames })
          .replace('viewBox=', 'width="752" height="752" viewBox=')
          .replace(/(<svg[^>]+>)/, '$1<style>text{font-weight:700;font-family:sans-serif;font-size:19px;text-anchor:middle;fill:#38291f}.end{text-anchor:end}.start{text-anchor:start}.range-mark{font-size:16px}.gap-label{font-size:11px}.dial-gap path{fill:none;stroke:#9a7551;stroke-width:1.5;stroke-dasharray:3 3}.range-seam{fill:none;stroke:#493729;stroke-width:1.5}</style>');
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        try { wheel = await loadImage(url); } finally { URL.revokeObjectURL(url); }
      }
      let coverMissing = false;
      if (include?.checked && !cover) {
        try { cover = await loadImage(day.cover.url, true); }
        catch { coverMissing = true; }
      }
      if (generation !== attempt || !modal.open) return;
      if (coverMissing) include.checked = false;
      const withCover = Boolean(include?.checked && cover);

      ctx.fillStyle = '#fbf1df';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = '#d6bc98';
      ctx.lineWidth = 4;
      ctx.strokeRect(35, 35, width - 70, height - 70);
      ctx.fillStyle = '#1465a9';
      ctx.font = '700 55px ' + font;
      ctx.textAlign = 'left';
      ctx.fillText('원하루', 87, 120);
      ctx.fillStyle = '#38291f';
      ctx.font = '700 72px ' + font;
      const title = textLines(ctx, day.title, width - 174);
      title.forEach((line, index) => ctx.fillText(line, 87, 208 + index * 74));
      const drawTop = Math.max(292, 155 + title.length * 74);
      const diameter = withCover ? 752 : 850;
      ctx.drawImage(wheel, (width - diameter) / 2, drawTop, diameter, diameter);
      const contentY = drawTop + diameter + 54;
      ctx.font = '600 31px system-ui, sans-serif';
      const allPlaces = textLines(ctx, places.join(' · '), width - 174);
      const maxPlaceLines = withCover ? 4 : 8;
      const placeLines = allPlaces.slice(0, maxPlaceLines);
      if (allPlaces.length > maxPlaceLines) placeLines[maxPlaceLines - 1] = placeLines[maxPlaceLines - 1].slice(0, -2) + '…';
      placeLines.forEach((line, index) => ctx.fillText(line, 87, contentY + index * 42));
      if (withCover) {
        const photoTop = Math.max(contentY + placeLines.length * 42 + 18, 1200);
        cropCover(ctx, cover, 87, photoTop, 906, Math.min(540, height - photoTop - 76));
      }
      save.disabled = false;
      status.textContent = coverMissing ? '대표 사진을 불러오지 못했어요. 원형표 이미지는 저장할 수 있어요.' : '';
    } catch {
      if (attempt === generation) status.textContent = '미리보기를 만들지 못했어요. 다시 열어주세요.';
    }
  }

  include?.addEventListener('change', () => void draw());
  save.addEventListener('click', () => {
    canvas.toBlob(blob => {
      if (!blob) { status.textContent = '이미지를 저장하지 못했어요.'; return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = (day.title.replace(/[\\/:*?"<>|]/g, '_') || '원하루') + '.png';
      link.hidden = true;
      modal.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });
  return {
    open() { modal.showModal(); void draw(); },
    destroy() { generation++; controller.abort(); modal.remove(); },
  };
}
