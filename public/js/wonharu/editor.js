import { seoulDate } from '../calendar-grid.js';
import { request } from '../daylog/api.js';
import { compress, uploadWebp } from '../daylog/image.js';
import { imageTypes, limits } from '../daylog/config.js';
import { dial, escape, icon } from './art.js';
import { dialVideoFrames } from './thumbnail.js';
import { chooseVideoClip } from './clip.js';
import { mountDialEditor, overlaps } from './dial-editor.js';
import { attachmentsFor, clockValue, DAY_MINUTES, DEFAULT_RANGE, fitRange, FULL_RANGE, fullDay, hasLocation, insideRange, INTRO_LIMIT, MAX_DAY_MEDIA, MAX_STOP_MEDIA, MAX_STOPS, MIN_RANGE, VIDEO_LIMIT, minuteAt, movementAdvice, ordered, rangeOf, REVIEW_LIMIT, stickerLabels, themeFor, themes, time, TRANSIT_NOTE_LIMIT, transitModes, validDate, validRange, visibilityLabels } from './model.js';

const uploadPrefix = '/api/daylog/wonharu/uploads/';
const isVideo = file => file.type.startsWith('video/');
const rangeLabel = ({ start, end }) => start < end ? time(start) + '–' + time(end) : '시간 입력';

async function upload(day, slot, blob, access) {
  const url = uploadPrefix + day + '/' + slot;
  if (blob.type === 'image/webp') return uploadWebp(url, blob, access, () => {});
  if (blob.size > VIDEO_LIMIT) throw new Error('영상을 3MB 이하의 짧은 구간으로 다듬어주세요.');
  const response = await fetch(url, {
    method: 'PUT', headers: { 'Content-Type': blob.type, Authorization: 'Bearer ' + access },
    body: blob, signal: AbortSignal.timeout(30000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '영상을 전송하지 못했어요. 다시 시도해주세요.');
  return result;
}

const recoveryKey = 'wonharu:draw-draft:v1';
const dayInputs = ['title', 'introduction', 'location', 'date', 'kind', 'category', 'visibility'];
const stopInputs = ['activity', 'start', 'end', 'place', 'latitude', 'longitude', 'review',
  'transit-mode', 'transit-minutes', 'transit-note', 'color', 'doodle'];

function recoverDraft() {
  try {
    const value = JSON.parse(sessionStorage.getItem(recoveryKey));
    return value && /^[a-f0-9-]{36}$/.test(value.id) && Array.isArray(value.stops) && value.stops.length <= MAX_STOPS
      && value.stops.every(stop => /^[a-f0-9-]{36}$/.test(stop?.id)) ? value : null;
  } catch { return null; }
}

export function mountEditor(host, { login, share, existing, date, selectedStop, recording = false }) {
  const recovery = !existing && recoverDraft();
  const id = existing?.id || recovery?.id || crypto.randomUUID();
  const revision = existing?.revision || 0;
  const origin = existing?.source || null;
  const initialStops = existing?.stops || [];
  const placeSearches = new WeakMap();
  const media = new Map();
  let selected, draft, saved = false, preparingMedia = false, draftReady = false;
  const visibility = existing?.visibility || 'private';
  const signInUrl = login();
  const attachmentLogin = `<a class="pill attachment-login" data-media-login href="${escape(signInUrl)}">${icon('image', 17)} 로그인하고 첨부</a>`;
  // 새 하루는 10:00~22:00, 예전에 저장한 하루는 0시~24시를 기본으로 쓴다.
  let range = existing ? rangeOf(existing) : validRange(recovery?.range) ? recovery.range : { ...DEFAULT_RANGE };
  host.innerHTML = `<section class="editor-card"><header class="editor-head"><h1>${recording ? '오늘 기록하기' : existing ? '하루 일정표 편집' : '하루 그리기'}</h1>
  ${origin ? `<p><a class="original-link" href="/day/${encodeURIComponent(origin)}">원본 하루 보기</a></p>` : ''}
  <aside class="draft-notice" data-draft-notice hidden>
    <p>제목과 일정은 지금 탭에 임시로 남아요. 로그인하고 돌아와 이어서 작성할 수 있어요.</p>
    <p>사진과 영상은 로그인하고 돌아온 뒤에 붙일 수 있어요.</p>
    <p data-draft-error role="status" hidden>이 브라우저에서 임시저장이 되지 않아요. 로그인부터 해주세요.</p>
  </aside>
  ${recovery ? '<p class="draft-resumed">작성하던 시간표를 불러왔어요.</p>' : ''}</header>
  <form class="editor-form" novalidate data-can-attach="false">
  <fieldset class="form-fields">
    <fieldset class="day-cover-layout draw-start"><legend>하루 시작하기</legend>
      <div class="day-cover-copy">
        <label class="day-cover-title">하루 제목<input name="title" maxlength="72" required placeholder="예: 성수 나들이" value="${escape(existing?.title)}"></label>
        <label class="day-cover-intro">한 줄 소개<textarea name="introduction" maxlength="${INTRO_LIMIT}" rows="2" placeholder="어떤 하루였나요?">${escape(existing?.introduction)}</textarea></label>
      </div>
      <fieldset class="day-cover-slot" data-id="cover"><legend>대표 사진</legend>
          <div class="file-preview"></div>
          <label class="file-control day-cover-upload">
            ${icon('image', 24)}
            <span class="day-cover-add">대표 사진 추가</span><span class="day-cover-replace">사진 바꾸기</span>
            <input class="sr-only" type="file" name="cover" accept="${imageTypes.join(',')}">
          </label>
        ${attachmentLogin}
      </fieldset>
    </fieldset>
  <div class="editor-layout">
  <section class="editor-preview draw-paper" aria-labelledby="draw-clock">
    <h2 id="draw-clock">나의 원하루 시간표</h2><p>빈 곳을 그어 일정을 만들고, 칸 끝을 끌어 시간을 바꿔요.</p>
    <div class="draw-first-action"><button type="button" class="crayon" data-add>${icon('pencil', 18)} 일정 추가</button></div>
    <div class="preview-palette" data-palette aria-hidden="true"></div>
    <div data-preview></div><p class="draw-range" data-range aria-live="polite"></p>
    <fieldset class="range-tools"><legend>원의 시간</legend>
      <label>시작<input type="time" name="range-start" step="900"></label><span aria-hidden="true">~</span>
      <label>끝<input type="time" name="range-end" step="900"></label>
      <button type="button" class="pill" data-range="fit">일정에 맞추기</button>
      <button type="button" class="pill" data-range="full">24시간</button>
      <p class="range-note" data-range-note aria-live="polite"></p></fieldset>
    <section class="draw-tools" aria-labelledby="draw-stops-title">
      <h3 id="draw-stops-title">일정 칸</h3>
      <div class="draw-stops" data-steps aria-label="작성 중인 일정"></div>
      <ul class="movement-checks" data-movement aria-label="일정 사이 이동 시간" aria-live="polite"></ul>
    </section>
  </section>
  <div class="editor-detail">
    <div data-stops></div>
    <p class="draw-empty" data-empty>시간표를 그리면 이곳에서 활동 이름을 적고 사진이나 영상을 붙일 수 있어요.</p>
    <details class="day-settings"><summary>날짜·장소·테마</summary>
      <div class="day-cover-meta">
        <label><span>${icon('calendar', 15)} 날짜</span><input type="date" name="date" value="${escape(existing?.date || date)}" required${recording ? ' readonly' : ''}></label>
        <label><span>${icon('pin', 15)} 하루의 장소</span><input name="location" maxlength="80" placeholder="예: 성수" value="${escape(existing?.location)}"></label>
      </div>
      <fieldset class="day-cover-choices"${recording ? ' hidden' : ''}><legend>하루 구분</legend>
        <div class="day-kind-choices">
          ${[['', '자동', '날짜에 따라 표시'], ['plan', '예정', '예정'], ['record', '기록', '기록']].map(([value, label, title]) =>
            `<label><input class="sr-only" type="radio" name="kind" value="${value}" aria-label="${title}"${value === (existing?.kind || '') ? ' checked' : ''}><span>${label}</span></label>`).join('')}
        </div>
      </fieldset>
      <fieldset class="day-cover-choices"><legend>테마</legend>
        <div class="day-theme-choices">
          ${Object.entries(themes).map(([value, theme]) => `<label style="--theme-ink:${theme.palette[0][1]}">
            <input class="sr-only" type="radio" name="category" value="${value}" aria-label="${theme.label}"${value === (existing?.category || 'everyday') ? ' checked' : ''}>
            <span><i aria-hidden="true"></i>${theme.filter}</span></label>`).join('')}
        </div>
      </fieldset>
    </details>
    <label class="sharing-select">공유 범위<select name="visibility" aria-describedby="visibility-description"${recording ? ' disabled' : ''}>
      ${Object.entries(visibilityLabels).map(([value, label]) => `<option value="${value}"${value === visibility ? ' selected' : ''}>${label}</option>`).join('')}
    </select></label>
    <p class="visibility-note" id="visibility-description"></p>
    <p class="visibility-note">${recording ? '기록을 완료하면 이 일정이 내 달력의 기록으로 바뀌어요. 날짜와 공개 설정은 유지돼요.' : '하루를 저장하면 내 달력과 보관함의 내 일정에 들어가요.'}</p>
    <aside data-public-review class="draft-notice" hidden>
      <label class="visibility"><input type="checkbox" name="hide-location"${existing?.hideLocation ? ' checked' : ''}${recording ? ' disabled' : ''}> 장소명과 지도 위치 숨기기</label>
      <p>사진·영상이나 직접 쓴 글에 집, 학교, 자주 가는 장소가 드러나는지 확인해주세요.</p>
      <details><summary>다른 사람이 볼 사진·영상과 장소</summary><div data-public-assets></div></details>
    </aside>
    <div class="editor-buttons"><button class="crayon" type="submit">${icon('save', 19)} ${recording ? '기록 완료' : '하루 저장'}</button>
    </div>
    <p class="error" role="status"></p>
  </div></div>
  </fieldset></form></section>
  <dialog class="clip-editor" aria-labelledby="clip-title"></dialog>
  <dialog class="attachment-viewer" aria-label="일정 사진 보기"><button type="button" class="plain icon-button" aria-label="닫기">${icon('close')}</button><img alt="일정 사진"></dialog>`;

  const form = host.querySelector('form');
  const fields = form.querySelector('.form-fields');
  const list = form.querySelector('[data-stops]');
  const preview = host.querySelector('[data-preview]');
  const chosenRange = host.querySelector('[data-range]');
  const palette = host.querySelector('[data-palette]');
  const steps = host.querySelector('[data-steps]');
  const movement = host.querySelector('[data-movement]');
  const status = host.querySelector('.error');
  const add = form.querySelector('[data-add]');
  const clipDialog = host.querySelector('.clip-editor');
  const viewer = host.querySelector('.attachment-viewer');
  const notice = host.querySelector('[data-draft-notice]');
  function rememberDraft() {
    if (!draftReady || existing || saved || (!recovery && window.daylogAuth?.token())) return;
    const record = {
      id, range, selected, hideLocation: form.elements['hide-location'].checked,
      day: Object.fromEntries(dayInputs.map(name => [name, form.elements[name].value])),
      stops: rows().map(row => ({ id: row.dataset.id, fields: Object.fromEntries(stopInputs.map(name => [name, input(row, name).value])) })),
    };
    try { sessionStorage.setItem(recoveryKey, JSON.stringify(record)); }
    catch { notice.querySelector('[data-draft-error]').hidden = false; }
  }
  form.addEventListener('click', event => {
    if (event.target.closest('[data-media-login]')) rememberDraft();
  });
  viewer.querySelector('button').addEventListener('click', () => viewer.close());

  const entries = row => media.get(row.dataset.id) || [];
  const rows = () => [...list.children];
  const getRow = id => rows().find(row => row.dataset.id === id);
  const input = (row, name) => row.querySelector(`[name="${name}"]`);
  // 시각 입력(00:00~23:59)을 원의 시간선으로. 자정을 넘는 원이면 시작 전 시각은 다음 날로 본다.
  const onLine = minute => Number.isFinite(minute) && range.end > DAY_MINUTES && minute < range.start ? minute + DAY_MINUTES : minute;
  const stopValues = row => {
    const color = input(row, 'color').value;
    const start = onLine(minuteAt(input(row, 'start').value));
    let end = onLine(minuteAt(input(row, 'end').value));
    if (Number.isFinite(start) && Number.isFinite(end) && end <= start) end += DAY_MINUTES;
    const mode = input(row, 'transit-mode').value;
    const minutes = input(row, 'transit-minutes').valueAsNumber;
    const note = input(row, 'transit-note').value.trim();
    const transit = mode || Number.isFinite(minutes) || note
      ? { mode: mode || null, minutes: Number.isFinite(minutes) ? Math.round(minutes) : null, note } : null;
    return {
      id: row.dataset.id,
      title: input(row, 'activity').value.trim(),
      place: input(row, 'place').value.trim(),
      latitude: Number.isFinite(input(row, 'latitude').valueAsNumber) ? input(row, 'latitude').valueAsNumber : null,
      longitude: Number.isFinite(input(row, 'longitude').valueAsNumber) ? input(row, 'longitude').valueAsNumber : null,
      start, end,
      color: color === '' ? null : Number(color),
      doodle: input(row, 'doodle').value || null,
      review: input(row, 'review').value.trim(),
      transit,
    };
  };

  function paintOptions(row, color = input(row, 'color').value, sticker = input(row, 'doodle').value) {
    const theme = themeFor(form.elements.category.value);
    const colors = input(row, 'color');
    colors.innerHTML = '<option value="">기본색</option>' + theme.palette.map(([name], i) => `<option value="${i}">${name}</option>`).join('');
    colors.value = theme.palette[color] ? color : '';
    const doodles = input(row, 'doodle');
    doodles.innerHTML = '<option value="">스티커 없음</option>' + theme.stickers.map(name => `<option value="${name}">${stickerLabels[name]}</option>`).join('');
    doodles.value = theme.stickers.includes(sticker) ? sticker : '';
  }

  const dialStops = () => ordered(rows().map(stopValues).filter(stop => stop.start < stop.end));
  const thumbnails = dialVideoFrames(() => { if (preview.isConnected) renderDial(); else thumbnails.destroy(); });
  function renderDial() {
    const category = form.elements.category.value;
    const stops = dialStops().map(stop => {
      const attachments = entries(getRow(stop.id)).map(({ file, uploaded, url }) => ({ type: file?.type || uploaded.type, url }));
      const resize = !draft?.invalid && draft?.stopId === stop.id ? { start: draft.start, end: draft.end } : {};
      return { ...stop, ...resize, title: stop.title || '새 일정', attachments };
    });
    thumbnails.sync(stops);
    preview.innerHTML = dial(stops, { category, selected, interactive: true, editing: true, draft, showMedia: true, videoFrames: thumbnails.frames, range });
    const current = draft || stops.find(stop => stop.id === selected);
    chosenRange.textContent = current ? rangeLabel(current) + (draft?.invalid ? ' · 다른 일정과 겹쳐요' : '') : time(range.start) + '부터 ' + time(range.end) + '까지';
    chosenRange.classList.toggle('invalid', Boolean(draft?.invalid));
  }

  const publicReview = form.querySelector('[data-public-review]');
  const reviewDetails = publicReview.querySelector('details');
  function renderPublicReview() {
    const scope = form.elements.visibility.value;
    const hiding = form.elements['hide-location'].checked;
    form.querySelector('#visibility-description').textContent = {
      private: '내 달력과 보관함에서 나만 볼 수 있어요.',
      unlisted: '홈에는 표시되지 않아요. 링크를 받은 사람은 로그인 없이 볼 수 있어요.',
      public: '홈에 표시되고 링크를 받은 사람도 볼 수 있어요.',
    }[scope];
    publicReview.hidden = scope === 'private';
    if (publicReview.hidden || !reviewDetails.open) return;
    const assets = items => items.map(item => !item.url ? '' : isVideo(item.file || item.uploaded)
      ? `<video src="${escape(item.url)}" controls playsinline preload="metadata" aria-label="공개될 영상"></video>`
      : `<img src="${escape(item.url)}" alt="공개될 사진" loading="lazy">`).join('');
    const cover = media.get('cover') || [];
    const summary = publicReview.querySelector('[data-public-assets]');
    const html = `<p>${hiding ? '장소와 지도 위치를 숨겨요.' : escape(form.elements.location.value)}</p>${assets(cover)}${rows().map(row => {
      const stop = stopValues(row);
      return `<p>${escape([stop.title || '일정', hiding ? '' : stop.place, !hiding && hasLocation(stop) ? '좌표 포함' : ''].filter(Boolean).join(' · '))}</p>${assets(entries(row))}`;
    }).join('')}`;
    if (summary.dataset.markup !== html) {
      summary.dataset.markup = html;
      summary.innerHTML = html;
    }
  }
  reviewDetails.addEventListener('toggle', renderPublicReview);

  function refresh() {
    renderPublicReview();
    for (const row of rows()) row.hidden = row.dataset.id !== selected;
    form.querySelector('[data-empty]').hidden = Boolean(selected);
    add.disabled = rows().length >= MAX_STOPS;
    const theme = themeFor(form.elements.category.value);
    palette.innerHTML = theme.palette.map(([, color]) => `<i style="--swatch:${color}"></i>`).join('');
    const values = rows().map(stopValues);
    steps.innerHTML = values.map((stop, i) => `<button type="button" class="draw-stop" data-select="${stop.id}" aria-pressed="${stop.id === selected}"
      style="--stop-ink:${theme.palette[stop.color ?? i % theme.palette.length][1]}">
      <span class="draw-stop-title">${escape(stop.title || '새 일정')}</span>
      <small>${rangeLabel(stop)}</small></button>`).join('');
    const timed = ordered(values.filter(stop => stop.start < stop.end));
    movement.innerHTML = timed.slice(1).map((stop, i) => {
      const previous = timed[i];
      const advice = movementAdvice(previous, stop);
      const insufficient = Number.isInteger(stop.transit?.minutes) && stop.start - previous.end < stop.transit.minutes;
      return `<li class="${insufficient ? 'movement-short' : ''}"><span>${escape(previous.title || '새 일정')} → ${escape(stop.title || '새 일정')}</span><strong>${advice}</strong></li>`;
    }).join('');
    renderDial();
    rememberDraft();
  }

  function choose(id, focus = false) {
    selected = id;
    status.textContent = '';
    refresh();
    if (focus) input(getRow(id), 'activity').focus();
  }

  function setRange(row, { start, end }) {
    input(row, 'start').value = clockValue(start);
    input(row, 'end').value = clockValue(end);
  }

  // 원 범위 바꾸기: 일정이 원 밖으로 나가면 바꾸지 않고 알려준다.
  const rangeNote = host.querySelector('[data-range-note]');
  function showRange() {
    form.elements['range-start'].value = clockValue(range.start);
    form.elements['range-end'].value = clockValue(range.end);
  }
  function applyRange(next) {
    const outside = dialStops().filter(stop => !insideRange(next, stop));
    if (!validRange(next)) { rangeNote.textContent = `원은 ${MIN_RANGE / 60}시간 이상, 24시간 이하로 정해주세요.`; showRange(); return; }
    if (outside.length) { rangeNote.textContent = `'${outside[0].title || '새 일정'}'이 원 밖으로 나가요. 일정을 먼저 옮겨주세요.`; showRange(); return; }
    // 시간선 값이 바뀌면 일정 시각도 같은 날짜 기준으로 다시 적는다.
    const stops = dialStops();
    range = next;
    for (const stop of stops) setRange(getRow(stop.id), stop);
    rangeNote.textContent = fullDay(range) ? '하루 전체(24시간)를 한 바퀴로 그려요.' : '';
    showRange();
    refresh();
  }
  function rangeFromInputs() {
    const start = minuteAt(form.elements['range-start'].value);
    let end = minuteAt(form.elements['range-end'].value);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
    if (end <= start) end += DAY_MINUTES;
    return { start, end };
  }

  const pick = (label, glyph, name, accept, attributes = '') => `<label class="pill file-control">${icon(glyph, 17)} ${label}
    <input class="sr-only" type="file" name="${name}" accept="${accept}" ${attributes}></label>`;

  function append(stop) {
    const row = document.createElement('fieldset');
    row.dataset.id = stop?.id || crypto.randomUUID();
    row.innerHTML = `<legend>선택한 일정</legend><div class="stop-editor">
      <label class="activity-field">활동 이름<input name="activity" maxlength="48" required placeholder="예: 전시 보기" value="${escape(stop?.title)}"></label>
      <label>시작 시각<input type="time" name="start" step="900" required></label>
      <label>종료 시각<input type="time" name="end" step="900" required></label>
      <details class="stop-options"><summary>장소·이동·한줄평·꾸미기</summary><div class="stop-extra">
      <fieldset class="diary-fields"><legend>그림일기</legend>
        <label class="review-field">한줄평<input name="review" maxlength="${REVIEW_LIMIT}" placeholder="예: 창가 자리가 금방 차요" value="${escape(stop?.review)}"></label>
        <div class="transit-line"><label>이전 장소에서<select name="transit-mode"><option value="">이동 방법</option>
        ${Object.entries(transitModes).map(([value, [label]]) => `<option value="${value}"${stop?.transit?.mode === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
        <label>걸린 시간(분)<input type="number" name="transit-minutes" min="0" max="600" step="1" inputmode="numeric" value="${escape(stop?.transit?.minutes)}"></label></div>
        <label class="review-field">이동 메모<input name="transit-note" maxlength="${TRANSIT_NOTE_LIMIT}" placeholder="예: 성수역 3번 출구에서 5분" value="${escape(stop?.transit?.note)}"></label>
      </fieldset>
      <div class="stop-location"><div class="place-line"><label>장소<input name="place" maxlength="80" placeholder="선택" value="${escape(stop?.place)}"></label>
      <button type="button" class="pill" data-find-place>위치 찾기</button></div>
      <div data-place-results></div><details class="coordinate-fields"><summary>${hasLocation(stop) ? '등록된 위치' : '좌표 직접 입력'}</summary>
      <div class="details-grid"><label>위도<input type="number" name="latitude" min="-90" max="90" step="any" value="${escape(stop?.latitude)}"></label>
      <label>경도<input type="number" name="longitude" min="-180" max="180" step="any" value="${escape(stop?.longitude)}"></label></div></details></div>
      ${stop?.event ? `<a class="pill event-reference" href="${escape(stop.event.url || '/seoul-events/' + encodeURIComponent(stop.event.source) + '/' + encodeURIComponent(stop.event.id) + '?date=' + encodeURIComponent(existing.date || ''))}" target="_blank" rel="noopener noreferrer">원본 행사 보기 ↗</a>` : ''}
      <label>색연필<select name="color"></select></label>
      <label>스티커<select name="doodle"></select></label>
      </div></details>
      <details class="slot-media"${!stop && !list.children.length ? ' open' : ''}><summary>사진·영상 붙이기</summary><div class="file-tools">
        ${pick('사진·영상 선택', 'image', 'file', 'image/jpeg,image/png,image/webp,video/*', 'multiple')}
        ${pick('사진 촬영', 'camera', 'camera-photo', 'image/*', 'capture="environment"')}
        ${pick('영상 촬영', 'video', 'camera-video', 'video/*', 'capture="environment"')}
      </div>${attachmentLogin}<div class="file-preview"></div></details>
      <button type="button" class="text-button" data-remove>일정 삭제</button>
    </div>`;
    for (const picker of row.querySelectorAll('input[type=file]')) picker.disabled = !window.daylogAuth?.token();
    list.append(row);
    if (stop) setRange(row, stop);
    paintOptions(row, stop?.color ?? '', stop?.doodle || '');
    const previous = stop ? attachmentsFor(stop) : [];
    if (previous.length) {
      row.querySelector('.slot-media').open = true;
      media.set(row.dataset.id, previous.map(({ id, url, type, key }) => ({ id, url, uploaded: { type, key } })));
      renderAttachments(row);
    }
    return row;
  }

  function removeAttachment(row, item) {
    if (item.file) URL.revokeObjectURL(item.url);
    media.set(row.dataset.id, entries(row).filter(entry => entry !== item));
  }

  function renderAttachments(row) {
    renderPublicReview();
    const container = row.querySelector('.file-preview');
    container.replaceChildren();
    for (const item of entries(row)) {
      const video = isVideo(item.file || item.uploaded);
      const figure = document.createElement('div');
      figure.className = 'attachment';
      const asset = document.createElement(video ? 'video' : 'img');
      asset.className = 'upload-preview';
      if (item.url) asset.src = item.url;
      if (video) {
        asset.preload = 'metadata';
        asset.controls = true;
        asset.playsInline = true;
        asset.setAttribute('aria-label', '첨부한 영상');
        figure.append(asset);
      } else {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'plain';
        open.setAttribute('aria-label', '첨부한 사진 크게 보기');
        asset.alt = '';
        open.append(asset);
        open.addEventListener('click', () => {
          viewer.querySelector('img').src = item.url;
          viewer.showModal();
        });
        figure.append(open);
      }
      const tools = document.createElement('div');
      if (video) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'text-button';
        edit.textContent = '영상 다듬기';
        edit.addEventListener('click', () => withMedia(async () => {
          const original = item.source || item.file || await fetch(item.url).then(response => {
            if (!response.ok) throw new Error('저장된 영상을 열지 못했어요.');
            return response.blob();
          });
          const result = await chooseVideoClip(clipDialog, original, true);
          if (!result) return;
          if (item.file) URL.revokeObjectURL(item.url);
          Object.assign(item, { file: result, source: original, url: URL.createObjectURL(result), uploaded: null });
          renderAttachments(row);
          renderDial();
        }));
        tools.append(edit);
      }
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-button';
      remove.textContent = row.dataset.id === 'cover' ? '사진 삭제' : '첨부 삭제';
      remove.addEventListener('click', () => { removeAttachment(row, item); renderAttachments(row); renderDial(); });
      tools.append(remove);
      figure.append(tools);
      container.append(figure);
    }
  }

  async function withMedia(work) {
    if (preparingMedia || fields.disabled) return;
    preparingMedia = true;
    status.textContent = '';
    try { await work(); }
    catch (error) { status.textContent = error.message; }
    finally { preparingMedia = false; }
  }

  form.addEventListener('change', event => {
    const picker = event.target;
    if (picker.type !== 'file') return;
    const row = picker.closest('[data-id]');
    const files = [...picker.files];
    picker.value = '';
    if (!files.length || !window.daylogAuth?.token()) return;
    const cover = row.dataset.id === 'cover';
    void withMedia(async () => {
      for (const file of files) {
        const video = !cover && isVideo(file);
        if (video ? file.size > 100 * 1024 * 1024 : !imageTypes.includes(file.type) || file.size > limits.sourceImageBytes) {
          throw new Error(cover ? '대표 사진은 20MB 이하 JPG, PNG, WebP로 추가해주세요.' : '20MB 이하 JPG·PNG·WebP 사진이나 100MB 이하 영상을 골라주세요.');
        }
        const dayTotal = [...media.entries()].reduce((n, [slot, items]) => slot === 'cover' ? n : n + items.length, 0);
        if (!cover && (entries(row).length >= MAX_STOP_MEDIA || dayTotal >= MAX_DAY_MEDIA)) {
          throw new Error(`사진과 영상은 한 칸에 ${MAX_STOP_MEDIA}개, 하루에 ${MAX_DAY_MEDIA}개까지 붙일 수 있어요.`);
        }
        const stored = video ? await chooseVideoClip(clipDialog, file) : file;
        if (!stored) continue;
        if (cover) for (const previous of entries(row)) removeAttachment(row, previous);
        media.set(row.dataset.id, [...entries(row), {
          id: cover ? 'cover' : crypto.randomUUID(), file: stored, source: video ? file : null, url: URL.createObjectURL(stored),
        }]);
        renderAttachments(row);
        renderDial();
      }
    });
  });

  form.addEventListener('change', event => {
    // 시작을 바꾸면 원의 길이는 그대로 두고 함께 옮긴다. 끝을 바꾸면 길이가 바뀐다.
    if (event.target.name === 'range-start') {
      const start = minuteAt(event.target.value);
      if (Number.isFinite(start)) applyRange({ start, end: start + range.end - range.start });
    }
    if (event.target.name === 'range-end') {
      const next = rangeFromInputs();
      if (next) applyRange(next);
    }
  });
  host.querySelector('.range-tools').addEventListener('click', event => {
    const button = event.target.closest('[data-range]');
    if (!button) return;
    const stops = dialStops();
    applyRange(button.dataset.range === 'full' ? (stops.some(stop => stop.end > DAY_MINUTES) ? fitRange(stops) : { ...FULL_RANGE }) : fitRange(stops));
  });

  mountDialEditor(preview, {
    range: () => range,
    enabled: () => !fields.disabled && !preparingMedia && !saved,
    stops: dialStops,
    preview(next) { draft = next; renderDial(); },
    select: choose,
    reject() { status.textContent = '다른 일정과 시간이 겹쳐요. 빈 시간이나 일정 끝을 다시 그어주세요.'; },
    commit(range, stopId) {
      const incomplete = rows().find(row => !input(row, 'start').value && !input(row, 'end').value && !input(row, 'activity').value);
      const row = stopId ? getRow(stopId) : incomplete;
      if (!row && rows().length >= MAX_STOPS) {
        status.textContent = `일정은 하루에 ${MAX_STOPS}개까지 만들 수 있어요.`;
        return;
      }
      const target = row || append();
      setRange(target, range);
      choose(target.dataset.id, !stopId);
    },
  });
  steps.addEventListener('click', event => {
    const button = event.target.closest('[data-select]');
    if (!button) return;
    choose(button.dataset.select);
    [...steps.children].find(item => item.dataset.select === button.dataset.select)?.focus();
  });
  add.addEventListener('click', () => choose(append().dataset.id, true));
  async function findPlace(row) {
    const q = input(row, 'place').value.trim();
    const results = row.querySelector('[data-place-results]');
    const button = row.querySelector('[data-find-place]');
    placeSearches.get(row)?.abort();
    if (!window.daylogAuth?.token()) {
      results.innerHTML = '<p role="status">장소 검색은 로그인 후 사용할 수 있어요. 좌표는 직접 입력할 수 있어요.</p>';
      return;
    }
    if (q.length < 2) {
      results.innerHTML = '<p role="status">장소 이름을 두 글자 이상 입력해주세요.</p>';
      return;
    }
    const controller = new AbortController();
    placeSearches.set(row, controller);
    button.disabled = true;
    results.innerHTML = '<p role="status">장소를 찾고 있어요…</p>';
    try {
      const { places } = await request('/places?' + new URLSearchParams({ q }), { signal: controller.signal });
      if (controller.signal.aborted) return;
      const matches = (places || []).filter(hasLocation).slice(0, 6);
      results.innerHTML = matches.length ? `<ul class="place-choices">${matches.map((place, i) => `<li><button class="plain" type="button" data-match="${i}"><strong>${escape(place.name)}</strong>${place.address ? `<small>${escape(place.address)}</small>` : ''}</button></li>`).join('')}</ul>`
        : '<p role="status">위치를 찾지 못했어요. 장소 이름을 바꾸거나 좌표를 직접 입력해주세요.</p>';
      for (const match of results.querySelectorAll('[data-match]')) {
        match.addEventListener('click', () => {
          const place = matches[Number(match.dataset.match)];
          input(row, 'place').value = place.name.slice(0, 80);
          input(row, 'latitude').value = place.latitude;
          input(row, 'longitude').value = place.longitude;
          row.querySelector('.coordinate-fields summary').textContent = '등록된 위치';
          results.replaceChildren();
          button.focus();
          refresh();
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) results.innerHTML = `<p role="status">${escape(error.message)}</p>`;
    } finally {
      if (placeSearches.get(row) === controller) button.disabled = false;
    }
  }

  list.addEventListener('click', event => {
    const control = event.target.closest('[data-remove],[data-find-place]');
    if (!control || preparingMedia) return;
    const row = control.closest('[data-id]');
    if (control.matches('[data-find-place]')) { void findPlace(row); return; }
    placeSearches.get(row)?.abort();
    for (const item of entries(row)) removeAttachment(row, item);
    media.delete(row.dataset.id);
    row.remove();
    choose(list.firstElementChild?.dataset.id);
    add.focus();
  });
  form.addEventListener('input', event => {
    const row = event.target.closest('[data-id]');
    if (['visibility', 'hide-location', 'location'].includes(event.target.name)) renderPublicReview();
    if (event.target.name === 'place') {
      placeSearches.get(row)?.abort();
      row.querySelector('[data-place-results]').replaceChildren();
      input(row, 'latitude').value = '';
      input(row, 'longitude').value = '';
      row.querySelector('.coordinate-fields summary').textContent = '좌표 직접 입력';
    }
    if (event.target.name === 'category') for (const item of rows()) paintOptions(item);
    if ((row && row.dataset.id !== 'cover' && event.target.type !== 'file') || event.target.name === 'category') refresh();
    else if (event.target.type !== 'file') rememberDraft();
  });
  form.addEventListener('change', event => { if (event.target.type !== 'file') rememberDraft(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saved || fields.disabled || preparingMedia) return;
    const access = window.daylogAuth?.token();
    if (!access) {
      rememberDraft();
      location.assign(signInUrl);
      return;
    }
    const stops = ordered(rows().map(stopValues));
    const title = form.elements.title.value.trim();
    const date = form.elements.date.value;
    if (!title || !validDate(date)) {
      status.textContent = '하루 제목과 날짜를 입력해주세요.';
      if (title) form.querySelector('.day-settings').open = true;
      form.elements[title ? 'date' : 'title'].focus();
      return;
    }
    if (!stops.length) {
      status.textContent = '원에서 빈 시간을 그어 첫 일정을 만들어주세요.';
      add.focus();
      return;
    }
    const invalid = stops.find(stop => !stop.title || !(stop.start < stop.end) || overlaps(stops, stop, stop.id));
    if (invalid) {
      choose(invalid.id, true);
      status.textContent = '활동 이름을 적고 시작·종료 시각과 겹치는 일정이 있는지 확인해주세요.';
      return;
    }
    const outside = stops.find(stop => !insideRange(range, stop));
    if (outside) {
      choose(outside.id, true);
      status.textContent = `일정 시간이 원(${time(range.start)}~${time(range.end)}) 밖에 있어요. 시각이나 원의 시간을 바꿔주세요.`;
      return;
    }

    const badLocation = stops.find(stop => (stop.latitude != null || stop.longitude != null) && !hasLocation(stop));
    if (badLocation) {
      choose(badLocation.id);
      const row = getRow(badLocation.id);
      row.querySelector('.stop-options').open = true;
      row.querySelector('.coordinate-fields').open = true;
      input(row, 'latitude').focus();
      status.textContent = '위도와 경도를 모두 올바르게 입력해주세요.';
      return;
    }
    const visibility = form.elements.visibility.value;
    const record = { title, introduction: form.elements.introduction.value.trim(), location: form.elements.location.value.trim(), category: form.elements.category.value, visibility, hideLocation: form.elements['hide-location'].checked, date, kind: recording ? 'record' : form.elements.kind.value || null, ...(recording ? { recordComplete: true } : {}), source: origin, revision, cover: null,
      range: fullDay(range) && range.start === 0 ? null : range,
      stops: stops.map(stop => {
        if (!stop.review) delete stop.review;
        if (!stop.transit) delete stop.transit;
        return stop;
      }) };
    fields.disabled = true;
    try {
      async function store(item) {
        if (!item.uploaded) {
          const blob = isVideo(item.file) ? item.file : await compress(item.file);
          item.uploaded = await upload(id, item.id, blob, access);
        }
        return { id: item.id, ...item.uploaded };
      }

      for (const [i, stop] of stops.entries()) {
        stop.attachments = [];
        for (const item of entries(getRow(stop.id))) {
          status.textContent = `${i + 1}번째 일정의 사진과 영상을 올리고 있어요…`;
          stop.attachments.push(await store(item));
        }
      }
      const cover = entries(form.querySelector('[data-id="cover"]'))[0];
      if (cover) record.cover = await store(cover);
      status.textContent = '하루를 저장하고 있어요…';
      await request('/wonharu/days/' + id, { method: 'PUT', access, body: record });
      saved = true;
      thumbnails.destroy();
      if (!existing) {
        try { if (recoverDraft()?.id === id) sessionStorage.removeItem(recoveryKey); } catch {}
      }
      for (const items of media.values()) for (const attachment of items) {
        if (attachment.file) URL.revokeObjectURL(attachment.url);
      }
      host.querySelector('.editor-card').innerHTML = `<header class="editor-head"><h1>${recording ? '하루를 기록했어요' : '하루를 저장했어요'}</h1><p>${escape(title)}</p></header>
      <div class="editor-buttons"><a class="crayon" href="/day/${id}${recording ? '?play=1' : ''}">${recording ? '하루 재생' : '내 하루 보기'}</a>
      <a class="pill" href="/my-calendar?date=${escape(date)}">내 달력에서 보기</a>
      ${visibility !== 'private' ? '<button type="button" class="pill" data-share-new>공유 링크</button>' : '<a href="/library">보관함으로</a>'}</div>`;
      host.querySelector('[data-share-new]')?.addEventListener('click', () => share({ id, title }));
      host.querySelector('h1').tabIndex = -1;
      host.querySelector('h1').focus();
    } catch (error) {
      status.textContent = error.message || '하루를 저장하지 못했어요. 다시 시도해주세요.';
    } finally {
      if (!saved) fields.disabled = false;
    }
  });

  if (!form.elements.date.value) form.elements.date.value = seoulDate();
  if (existing?.cover) {
    const cover = form.querySelector('[data-id="cover"]');
    media.set('cover', [{ id: 'cover', url: existing.cover.url, uploaded: { type: existing.cover.type, key: existing.cover.key } }]);
    renderAttachments(cover);
  }
  initialStops.forEach(append);
  if (recovery) {
    for (const name of dayInputs) if (typeof recovery.day?.[name] === 'string') form.elements[name].value = recovery.day[name];
    if (!recovery.day?.visibility && recovery.isPublic === true) form.elements.visibility.value = 'public';
    if (!form.elements.visibility.value) form.elements.visibility.value = 'private';
    form.elements['hide-location'].checked = recovery.hideLocation === true;
    for (const stop of recovery.stops) {
      const row = append();
      row.dataset.id = stop.id;
      for (const name of stopInputs) if (typeof stop.fields?.[name] === 'string') input(row, name).value = stop.fields[name];
      paintOptions(row);
    }
  }
  showRange();
  selected = getRow(selectedStop || recovery?.selected)?.dataset.id || list.firstElementChild?.dataset.id;
  refresh();
  draftReady = true;
  return function syncAuth() {
    const loggedIn = Boolean(window.daylogAuth?.token());
    form.dataset.canAttach = String(loggedIn);
    for (const picker of form.querySelectorAll('input[type=file]')) picker.disabled = !loggedIn;
    form.querySelector('[type=submit]').lastChild.textContent = loggedIn
      ? (recording ? ' 기록 완료' : ' 하루 저장') : ' 로그인하고 저장';
    notice.hidden = loggedIn || Boolean(existing);
  };
}
