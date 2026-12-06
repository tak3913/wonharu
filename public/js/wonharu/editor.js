import { request } from '../daylog/api.js';
import { compress, uploadWebp } from '../daylog/image.js';
import { imageTypes, limits } from '../daylog/config.js';
import { dial, escape, icon } from './art.js';
import { MAX_STOPS, VIDEO_LIMIT, minuteAt, ordered, stickerLabels, stopsToFollow, themeFor, themes, time, validDate } from './model.js';

const uploadPrefix = '/api/daylog/wonharu/uploads/';
const videoTypes = ['video/mp4', 'video/webm'];

async function upload(day, stop, blob, access) {
  const url = uploadPrefix + day + '/' + stop;
  if (blob.type === 'image/webp') return uploadWebp(url, blob, access, () => {});
  const response = await fetch(url, {
    method: 'PUT', headers: { 'Content-Type': blob.type, Authorization: 'Bearer ' + access },
    body: blob, signal: AbortSignal.timeout(30000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '영상을 전송하지 못했어요. 다시 시도해주세요.');
  return result;
}

export function mountEditor(host, { login, share, source, date, existing }) {
  const id = existing?.id || crypto.randomUUID();
  const revision = existing?.revision || 0;
  const origin = existing?.source || source?.id || null;
  const initial = existing || source;
  const initialDate = existing?.date || date || '';
  const initialStops = existing?.stops || (source ? stopsToFollow(source.stops, () => crypto.randomUUID()) : []);
  const media = new Map();
  let selected;
  let saved = false;
  host.innerHTML = `<section class="editor-card"><header class="editor-head"><h1>${existing ? '하루 일정표 편집' : source ? '이 하루 따라 하기' : '하루 그리기'}</h1>
  ${origin ? `<p><a class="original-link" href="/day/${encodeURIComponent(origin)}">원본 하루 보기</a>${source ? ' · 시간과 장소를 바꾸고 내 사진을 붙여보세요.' : ''}</p>` : '<p>시간과 장면을 더하면 나만의 원형 시간표가 돼요.</p>'}</header>
  <div class="editor-layout">
  <form class="editor-form">
  <fieldset class="form-fields">
  <div class="details-grid">
  <label>하루 제목<input name="title" maxlength="72" required placeholder="예: 성수에서 보낸 토요일" value="${escape(initial?.title)}"></label>
  <label>하루의 장소<input name="location" maxlength="80" placeholder="선택" value="${escape(initial?.location)}"></label>
  <label>날짜<input type="date" name="date" value="${escape(initialDate)}" required></label>
  <label>테마<select name="category">${Object.entries(themes).map(([value, theme]) => `<option value="${value}"${value === (initial?.category || 'everyday') ? ' selected' : ''}>${theme.label}</option>`).join('')}</select></label>
  </div>
  <fieldset data-id="cover"><legend>하루 대표 사진</legend>
  <label>대표 사진 추가<input type="file" name="cover" accept="${imageTypes.join(',')}"></label>
  <div class="file-preview"></div></fieldset>
  <div data-stops></div>
  <button type="button" class="pill" data-add>+ 일정 추가</button>
  <fieldset><legend>공개 범위</legend>
  <label class="visibility"><input type="checkbox" name="public"${existing?.visibility === 'public' ? ' checked' : ''}> 홈에 공개하고 링크로 공유</label>
  <p>공개하면 로그인 없이 시간표와 사진·영상을 볼 수 있어요.</p></fieldset>
  <div class="editor-buttons"><button class="crayon" type="submit">${icon('save', 19)} 하루 저장</button>
  <a data-editor-login href="${escape(login())}">저장하려면 로그인</a></div>
  </fieldset>
  <p class="error" role="status"></p>
  </form>
  <aside class="editor-preview" aria-label="시간표 미리보기"><h2>시간표 미리보기</h2><div class="preview-palette" data-palette aria-hidden="true"></div><div data-preview></div><small>00시부터 24시까지</small></aside>
  </div></section>`;
  const form = host.querySelector('form');
  const fields = form.querySelector('.form-fields');
  const list = form.querySelector('[data-stops]');
  const add = form.querySelector('[data-add]');
  const preview = host.querySelector('[data-preview]');
  const palette = host.querySelector('[data-palette]');
  const status = host.querySelector('.error');
  const loginLink = host.querySelector('[data-editor-login]');

  function rowData(row) {
    const get = name => row.querySelector(`[name="${name}"]`);
    return {
      id: row.dataset.id, title: get('activity').value.trim(), place: get('place').value.trim(),
      start: minuteAt(get('start').value), end: get('midnight').checked ? 1440 : minuteAt(get('end').value),
      media: null,
      color: get('color').value ? Number(get('color').value) : null,
      doodle: get('doodle').value || null,
    };
  }

  function paintOptions(row, color = row.querySelector('[name="color"]').value, sticker = row.querySelector('[name="doodle"]').value) {
    const theme = themeFor(form.elements.category.value);
    const colors = row.querySelector('[name="color"]');
    colors.innerHTML = '<option value="">기본색</option>' + theme.palette.map(([name], i) => `<option value="${i}">${name}</option>`).join('');
    colors.value = theme.palette[color] ? color : '';
    const doodles = row.querySelector('[name="doodle"]');
    doodles.innerHTML = '<option value="">스티커 없음</option>' + theme.stickers.map(name => `<option value="${name}">${stickerLabels[name]}</option>`).join('');
    doodles.value = theme.stickers.includes(sticker) ? sticker : '';
  }

  function refresh() {
    const rows = [...list.children];
    rows.forEach((row, i) => {
      row.querySelector('legend').textContent = '일정 ' + (i + 1);
      row.querySelector('[data-remove]').hidden = rows.length === 1;
    });
    add.disabled = rows.length >= MAX_STOPS;
    const stops = ordered(rows.map(rowData).filter(stop => stop.start < stop.end));
    const category = form.elements.category.value;
    palette.innerHTML = themeFor(category).palette.map(([, color]) => `<i style="--swatch:${color}"></i>`).join('');
    preview.innerHTML = dial(stops.map(stop => ({ ...stop, title: stop.title || '일정' })), {
      category, selected, interactive: true,
    });
  }

  function append(stop, focus = false) {
    const row = document.createElement('fieldset');
    row.dataset.id = stop?.id || crypto.randomUUID();
    row.innerHTML = `<legend></legend><div class="stop-editor">
    <label>시작 시각<input type="time" name="start" required value="${stop ? time(stop.start) : ''}"></label>
    <label>종료 시각<input type="time" name="end" required${stop?.end === 1440 ? ' disabled' : ''} value="${stop && stop.end < 1440 ? time(stop.end) : ''}"></label>
    <label class="visibility"><input type="checkbox" name="midnight"${stop?.end === 1440 ? ' checked' : ''}> 자정에 종료 (24:00)</label>
    <span></span>
    <label>활동 이름<input name="activity" maxlength="48" required placeholder="예: 전시" value="${escape(stop?.title)}"></label>
    <label>장소<input name="place" maxlength="80" placeholder="선택" value="${escape(stop?.place)}"></label>
    <label>색연필<select name="color"></select></label>
    <label>스티커<select name="doodle"></select></label>
    <label class="upload">사진 또는 영상<input type="file" name="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"></label>
    <div class="stop-tail"><span>JPG·PNG·WebP 또는 3MB 이하 MP4·WebM</span><button type="button" class="text-button" data-remove>일정 삭제</button></div>
    <div class="file-preview"></div></div>`;
    list.append(row);
    paintOptions(row, stop?.color ?? '', stop?.doodle || '');
    if (stop?.media) useExisting(row, stop.media);
    if (focus) refresh();
    if (focus) row.querySelector('[name="start"]').focus();
  }

  function clearMedia(row) {
    const previous = media.get(row.dataset.id);
    if (previous?.file) URL.revokeObjectURL(previous.url);
    media.delete(row.dataset.id);
    row.querySelector('.file-preview').replaceChildren();
  }

  function useExisting(row, attachment) {
    media.set(row.dataset.id, { url: attachment.url, uploaded: { type: attachment.type, key: attachment.key } });
    previewAttachment(row, attachment.type, attachment.url);
  }

  function previewAttachment(row, type, url) {
    const container = row.querySelector('.file-preview');
    if (url) {
      const video = videoTypes.includes(type);
      const thumbnail = document.createElement(video ? 'video' : 'img');
      thumbnail.src = url;
      thumbnail.className = 'upload-preview';
      if (video) {
        thumbnail.preload = 'metadata';
        thumbnail.controls = true;
        thumbnail.playsInline = true;
        thumbnail.setAttribute('aria-label', '첨부한 영상 미리보기');
      } else thumbnail.alt = '첨부한 사진 미리보기';
      container.append(thumbnail);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button';
    remove.textContent = '첨부 삭제';
    remove.addEventListener('click', () => {
      row.querySelector('input[type="file"]').value = '';
      clearMedia(row);
    });
    container.append(remove);
  }

  form.addEventListener('input', event => {
    const row = event.target.closest('[data-id]');
    if (event.target.name === 'midnight') row.querySelector('[name="end"]').disabled = event.target.checked;
    if (event.target.name === 'category') for (const item of list.children) paintOptions(item);
    if ((row && row.dataset.id !== 'cover' && event.target.name !== 'file') || event.target.name === 'category') refresh();
  });
  form.addEventListener('change', event => {
    if (event.target.type !== 'file') return;
    const row = event.target.closest('[data-id]');
    const isCover = row.dataset.id === 'cover';
    status.textContent = '';
    const file = event.target.files[0];
    if (!file) return;
    const video = !isCover && videoTypes.includes(file.type);
    if (video ? file.size > VIDEO_LIMIT : !imageTypes.includes(file.type) || file.size > limits.sourceImageBytes) {
      event.target.value = '';
      status.textContent = isCover
        ? '대표 사진은 20MB 이하 JPG, PNG, WebP로 추가해주세요.'
        : '20MB 이하 JPG, PNG, WebP 사진 또는 3MB 이하 MP4, WebM 영상을 선택해주세요.';
      return;
    }
    clearMedia(row);
    const url = URL.createObjectURL(file);
    media.set(row.dataset.id, { file, url, uploaded: null });
    previewAttachment(row, file.type, url);
  });

  function selectSlice(event) {
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    const slice = event.target.closest('[data-stop]');
    if (!slice) return;
    event.preventDefault();
    selected = slice.dataset.stop;
    refresh();
    [...list.children].find(row => row.dataset.id === selected)?.querySelector('[name="start"]').focus();
  }
  preview.addEventListener('click', selectSlice);
  preview.addEventListener('keydown', selectSlice);
  add.addEventListener('click', () => append(null, true));
  list.addEventListener('click', event => {
    if (!event.target.closest('[data-remove]') || list.children.length <= 1) return;
    const row = event.target.closest('[data-id]');
    clearMedia(row);
    row.remove();
    refresh();
    add.focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saved || fields.disabled) return;
    const access = window.daylogAuth?.token();
    if (!access) {
      status.textContent = '하루를 저장하려면 로그인해주세요.';
      loginLink.focus();
      return;
    }
    const stops = ordered([...list.children].map(rowData));
    const title = form.elements.title.value.trim();
    if (!title || stops.some(stop => !stop.title || !(stop.start < stop.end))) {
      status.textContent = '제목과 활동명을 입력하고, 시작 시각보다 늦은 종료 시각을 선택해주세요.';
      return;
    }
    if (stops.some((stop, i) => i > 0 && stops[i - 1].end > stop.start)) {
      status.textContent = '시간이 겹치는 일정이 있어요. 시작·종료 시각을 확인해주세요.';
      return;
    }

    const visibility = form.elements.public.checked ? 'public' : 'private';
    const date = form.elements.date.value;
    if (!validDate(date)) {
      status.textContent = '하루의 날짜를 선택해주세요.';
      return;
    }
    const record = { title, location: form.elements.location.value.trim(), category: form.elements.category.value, visibility, date, source: origin, revision, cover: null, stops };
    fields.disabled = true;
    try {
      for (const [i, slot] of [...stops, { id: 'cover' }].entries()) {
        const attachment = media.get(slot.id);
        if (!attachment) continue;
        status.textContent = slot.id === 'cover' ? '대표 사진을 올리고 있어요…' : `${i + 1}번째 일정의 미디어를 올리고 있어요…`;
        const { file } = attachment;
        if (!attachment.uploaded) attachment.uploaded = await upload(id, slot.id, videoTypes.includes(file.type) ? file : await compress(file), access);
        if (slot.id === 'cover') record.cover = attachment.uploaded;
        else slot.media = attachment.uploaded;
      }
      status.textContent = '하루를 저장하고 있어요…';
      await request('/wonharu/days/' + id, { method: 'PUT', access, body: record });
      saved = true;
      for (const attachment of media.values()) if (attachment.file) URL.revokeObjectURL(attachment.url);
      host.querySelector('.editor-card').innerHTML = `<header class="editor-head"><h1>하루를 저장했어요</h1><p>${escape(title)}</p></header>
      <div class="editor-buttons"><a class="crayon" href="/day/${id}">내 하루 보기</a>
      ${visibility === 'public' ? '<button type="button" class="pill" data-share-new>공유 링크</button>' : '<a href="/library">보관함으로</a>'}</div>`;
      host.querySelector('[data-share-new]')?.addEventListener('click', () => share({ id, title }));
      host.querySelector('h1').tabIndex = -1;
      host.querySelector('h1').focus();
    } catch (error) {
      status.textContent = error.message || '하루를 저장하지 못했어요. 다시 시도해주세요.';
    } finally {
      if (!saved) fields.disabled = false;
    }
  });
  const today = new Date();
  if (!form.elements.date.value) {
    form.elements.date.value = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  if (existing?.cover) useExisting(form.querySelector('[data-id="cover"]'), existing.cover);
  if (initialStops.length) initialStops.forEach(stop => append(stop));
  else append();
  refresh();
  return function syncAuth() { loginLink.hidden = Boolean(window.daylogAuth?.token()); };
}
