import { BRAND, displayBrandName } from '../brand.js';
import { request } from './api.js';
import { imageTypes, imageUrl, limits, uuidPattern } from './config.js';
import { compress, uploadWebp } from './image.js';
import { mountMap, mapLink } from './map.js';
import { closeStory, playStory } from './story-launch.js';

const blank = () => ({ title: '', description: '', region: '', themes: [], audience: '', cost: null, estimatedMinutes: null, difficulty: '', tags: [], cover: '', images: [], stops: [] });
const stopDefaults = () => ({ name: '', kind: '', address: '', latitude: null, longitude: null, visitTime: '', stayMinutes: null, note: '', menu: '', tips: '', travelMode: '', cost: null, reservation: false, link: '', images: [] });
const mergeDraft = data => ({ ...blank(), ...data, stops: (data?.stops || []).map(stop => ({ ...stopDefaults(), ...stop })) });
const steps = ['기본 정보', '목적지 및 일정', '미리보기 및 공개'];
const difficulties = [['easy', '가벼운 코스'], ['moderate', '보통'], ['challenging', '활동량 많음']];
const travelModes = [['walk', '도보'], ['car', '자동차'], ['transit', '대중교통']];
const money = (value, max) => !Number.isInteger(value) || value < 0 || value > max;
const integer = value => value === '' ? null : Number(value);
function sameDraft(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameDraft(left[key], right[key]));
}
const fallback = '/assets/daylog/photo-fallback.svg';

export async function mountEditor({ root, userId, options, escape, minutes, preview, toast, isCurrent }) {
  const access = window.daylogAuth.token();
  const call = (path, options) => request(path, { access: window.daylogAuth?.token() && isCurrent() ? window.daylogAuth.token() : access, ...options });
  const params = new URLSearchParams(location.search);
  const activeKey = 'daylog:active-draft:' + userId;
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const suppliedId = params.get('id') || (!params.has('new') && read(activeKey));
  const id = uuidPattern.test(suppliedId || '') ? suppliedId : crypto.randomUUID();
  const localKey = 'daylog:draft:' + userId + ':' + id;
  const cache = read(localKey);
  const endpoint = '/mine/' + id;
  let data = blank();
  let author = BRAND.traveler;
  let revision = 0, liveRevision = null, version = 0, savedVersion = 0, current = 0;
  let pending, timer, conflict = false, savingPublication = false, readyForDeletion = [], failedUpload, inflightUpload = false;
  let drag, touchDrag, placeResults = [], placeStatus = '', placeQuery = '', searchMode = 'places';
  let map, selected = -1, pointTarget, sheetMode = 'split', sheetHeight = 44;
  let route, routeRequest, routeTimer, searchRequest, searchTimer, coordsKey = '', uploadProgress = '';
  let note = '편집한 내용은 자동으로 저장됩니다.';
  const urls = new Map(), fetching = new Map(), mapPhotos = new Set();
  let mounted = true;

  function dispose() {
    mounted = false;
    clearTimeout(timer);
    clearTimeout(routeTimer);
    clearTimeout(searchTimer);
    routeRequest?.abort();
    searchRequest?.abort();
    map?.dispose();
    closeStory();
    for (const url of urls.values()) URL.revokeObjectURL(url);
  }
  const alive = () => mounted && isCurrent();
  const mark = message => {
    note = message;
    const indicator = root.querySelector('#draft-status');
    if (alive() && indicator) indicator.textContent = message;
  };
  const persist = () => {
    try {
      localStorage.setItem(localKey, JSON.stringify({ data, revision, liveRevision, dirty: version > savedVersion }));
      localStorage.setItem(activeKey, JSON.stringify(id));
      return true;
    } catch { return false; }
  };
  const bindUrl = () => history.replaceState(null, '', '/create-course?id=' + id);
  if (suppliedId) {
    try {
      const server = await call(endpoint);
      if (!alive()) return dispose;
      if (server.status === 'archived') throw Object.assign(new Error('보관된 코스입니다.'), { status: 410 });
      author = server.author;
      revision = server.revision;
      liveRevision = server.liveRevision;
      data = mergeDraft(server.data);
      if (cache?.dirty) {
        conflict = cache.revision !== revision && !sameDraft(cache.data, server.data);
        data = mergeDraft(cache.data);
        if (!sameDraft(cache.data, server.data)) version++;
        if (!conflict) note = '이 브라우저에서 초안을 복구했습니다.';
      } else note = '서버 초안을 불러왔습니다.';
    } catch (error) {
      if (!alive()) return dispose;
      if (!cache || (error.status === 404 && cache.revision > 0) || error.status === 410) {
        if (error.status !== 404 || suppliedId === params.get('id')) {
          root.innerHTML = `<div class="frame simple-page"><h1>코스를 열 수 없어요</h1><p>${escape(error.message)}</p><a href="/my-log">마이로그</a> · <a href="/create-course?new=1">새 코스</a></div>`;
          return dispose;
        }
      } else {
        ({ data, revision, liveRevision } = cache);
        data = mergeDraft(data);
        version++;
        note = '브라우저에서 초안을 복구했습니다. 서버 저장을 다시 시도합니다.';
      }
    }
  }
  if (!alive()) return dispose;
  if (data.stops.length) selected = 0;
  bindUrl();
  if (conflict) note = '서버 초안이 변경되었습니다. 저장할 버전을 선택해주세요.';
  else if (version) schedule();

  function schedule() {
    clearTimeout(timer);
    if (!conflict && alive()) timer = setTimeout(() => { save().catch(() => {}); }, 850);
  }
  function changed() {
    version++;
    mark(persist() ? '브라우저에 저장됨 · 서버 저장 대기 중' : '브라우저 복구본을 저장하지 못했습니다. 서버 저장을 시도합니다.');
    schedule();
  }
  async function cleanup() {
    const paths = readyForDeletion;
    readyForDeletion = [];
    const results = await Promise.allSettled(paths.map(path => call('/images/' + id + '/' + path.split('/').pop().slice(0, -5), { method: 'DELETE' })));
    readyForDeletion.push(...paths.filter((_, index) => results[index].status === 'rejected'));
  }
  async function save(publish = false) {
    clearTimeout(timer);
    if (!alive() || conflict) return;
    if (pending) {
      await pending;
      if (!publish) { if (version > savedVersion) schedule(); return; }
    }
    if (!publish && version === savedVersion && revision) return;
    const saved = version;
    mark(publish ? '코스를 공개하는 중입니다.' : '서버에 저장하는 중입니다.');
    pending = call(endpoint, { method: 'PUT', body: { revision, data, publish } }).then(result => {
      revision = result.revision;
      liveRevision = result.liveRevision;
      savedVersion = saved;
      persist();
      if (alive()) mark(publish ? '공개되었습니다.' : '서버에 저장됨');
      if (version > saved) schedule();
      else if (alive() && !publish) void cleanup();
      return result;
    }).catch(error => {
      conflict = error.status === 409;
      const localSaved = persist();
      mark(conflict ? error.message : (localSaved ? '서버 저장 실패 · 브라우저 복구본 보관 중' : '저장에 실패했습니다. 페이지를 닫기 전에 다시 시도해주세요.'));
      if (conflict && alive()) render();
      throw error;
    }).finally(() => { pending = null; });
    return pending;
  }

  function localPhoto(path) {
    if (!path) return Promise.resolve(fallback);
    if (urls.has(path)) return Promise.resolve(urls.get(path));
    if (!fetching.has(path)) fetching.set(path, fetch(imageUrl(path), { headers: { Authorization: 'Bearer ' + (window.daylogAuth.token() || access) } })
        .then(response => { if (!response.ok) throw new Error(); return response.blob(); })
        .then(blob => {
          if (!alive()) return fallback;
          const url = URL.createObjectURL(blob);
          urls.set(path, url);
          return url;
        }).catch(() => fallback).finally(() => fetching.delete(path)));
    return fetching.get(path);
  }
  function hydrate(container) {
    for (const img of container.querySelectorAll('img[data-file]')) {
      localPhoto(img.dataset.file).then(url => { if (alive() && img.isConnected) img.src = url; });
    }
  }
  const image = (path, alt) => `<img src="${urls.get(path) || fallback}" data-file="${escape(path)}" alt="${alt}">`;
  function photos(type, index, paths, max) {
    return `<div class="upload-box"><div class="upload-photos">${paths.map((path, ordinal) => `<figure data-photo-card="${type}:${index}:${ordinal}">${image(path, ordinal + 1 + '번 사진')}
      ${paths.length > 1 ? `<div class="editor-photo-actions"><button type="button" class="button secondary drag-grip" draggable="true" data-photo-drag="${type}:${index}:${ordinal}" aria-label="${ordinal + 1}번 사진 끌어서 이동">↕</button>
      <button type="button" class="button secondary" data-photo-move="${type}:${index}:${ordinal}:-1" aria-label="${ordinal + 1}번 사진 앞으로" ${ordinal === 0 ? 'disabled' : ''}>↑</button>
      <button type="button" class="button secondary" data-photo-move="${type}:${index}:${ordinal}:1" aria-label="${ordinal + 1}번 사진 뒤로" ${ordinal + 1 === paths.length ? 'disabled' : ''}>↓</button></div>` : ''}
      <button type="button" class="button secondary" data-remove-image="${type}:${index}:${ordinal}">사진 삭제</button></figure>`).join('')}</div>
      ${paths.length < max || type === 'cover' ? `<label class="upload-label">${type === 'cover' && paths.length ? '대표 이미지 변경' : '사진 선택'}<input type="file" accept="${imageTypes.join(',')}" data-upload="${type}:${index}" ${inflightUpload ? 'disabled' : ''}></label>` : ''}
      <small>${paths.length}/${max}장 · JPG, PNG, WebP</small></div>`;
  }
  function basic() {
    return `<section class="editor-card editor-basic"><h2>코스 기본 정보</h2><div class="editor-fields">
      <label>코스 제목 <span>*</span><input data-field="title" maxlength="100" value="${escape(data.title)}" placeholder="예: 성수에서 천천히 보내는 오후"></label>
      <label>코스 소개<textarea data-field="description" maxlength="3000" rows="4" placeholder="이 하루를 어떻게 보내면 좋을까요?">${escape(data.description)}</textarea></label>
      <div class="fields-pair"><label>지역 <span>*</span><select data-field="region"><option value="">서울 지역 선택</option>${options.regions.map(region => `<option value="${region.id}" ${region.id === data.region ? 'selected' : ''}>${escape(region.name)}</option>`).join('')}</select></label>
      <label>추천 대상<input data-field="audience" maxlength="120" value="${escape(data.audience)}" placeholder="예: 전시를 좋아하는 친구"></label></div>
      <fieldset><legend>테마 *</legend><div class="editor-chips">${options.categories.map(item => `<label><input type="checkbox" data-theme="${item.id}" ${data.themes.includes(item.id) ? 'checked' : ''}> ${item.name}</label>`).join('')}</div></fieldset>
      <div class="fields-pair"><label>예상 비용 (원)<input type="number" min="0" max="100000000" data-field="cost" value="${escape(data.cost)}"></label>
      <label>태그<input data-field="tags" maxlength="320" value="${escape(data.tags.join(', '))}" placeholder="산책, 전시, 커피"></label></div>
      <div class="fields-pair"><label>추천 소요 시간 (분)<input type="number" min="1" max="1440" data-field="estimatedMinutes" value="${escape(data.estimatedMinutes)}"></label>
      ${selectField('난이도', 'data-field="difficulty"', data.difficulty, difficulties)}</div>
    </div></section><section class="editor-card"><h2>대표 이미지 *</h2>${photos('cover', 0, data.cover ? [data.cover] : [], 1)}
    <h2>추가 이미지</h2>${photos('course', 0, data.images, limits.additionalImages)}</section>`;
  }
  function stopField(stop, index, key, label, attrs = '') {
    return `<label>${label}<input data-stop="${index}:${key}" ${attrs} value="${escape(stop[key])}"></label>`;
  }
  function selectField(label, attribute, value, choices) {
    return `<label>${label}<select ${attribute}><option value="">미지정</option>${choices.map(([key, name]) => `<option value="${key}" ${value === key ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
  }
  function stopCard(stop, index) {
    return `<article class="editor-card stop-editor" data-stop-card="${index}" ${selected === index ? 'data-selected' : ''}><header><h3><button type="button" class="editor-stop-select" data-select-stop="${index}" aria-expanded="${selected === index}" aria-controls="editor-stop-fields-${index}"><span class="editor-marker">${index + 1}</span> <span data-stop-name="${index}">${escape(stop.name || '직접 등록한 장소')}</span></button></h3>
      <div class="editor-actions"><button class="button secondary drag-grip" type="button" draggable="true" data-drag="${index}" aria-label="${index + 1}번 장소 끌어서 이동">↕</button>
      <button class="button secondary" type="button" data-order="${index}:-1" ${index === 0 ? 'disabled' : ''} aria-label="${index + 1}번 장소 위로">↑</button>
      <button class="button secondary" type="button" data-order="${index}:1" ${index + 1 === data.stops.length ? 'disabled' : ''} aria-label="${index + 1}번 장소 아래로">↓</button>
      <button class="button secondary" type="button" data-delete-stop="${index}">삭제</button></div></header>
      <div class="editor-fields" id="editor-stop-fields-${index}" ${selected === index ? '' : 'hidden'}><div class="fields-pair">${stopField(stop,index,'name','장소명 *','maxlength="160"')}${stopField(stop,index,'kind','카테고리 *','maxlength="60"')}</div>
      ${stopField(stop,index,'address','주소 또는 좌표 *','maxlength="250"')}
      <div class="fields-pair">${stopField(stop,index,'latitude','위도','type="number" min="-90" max="90" step="any"')}${stopField(stop,index,'longitude','경도','type="number" min="-180" max="180" step="any"')}</div>
      <div class="editor-actions"><button class="button secondary geocode-button" type="button" data-geocode="${index}">주소로 좌표 확인</button>
      <button class="button secondary" type="button" data-map-place="${index}">지도에서 위치 지정</button></div>
      <div class="fields-pair">${stopField(stop,index,'visitTime','방문 시간','type="time"')}${stopField(stop,index,'stayMinutes','예상 체류 (분)','type="number" min="1" max="720"')}</div>
      <label>장소 소개<textarea data-stop="${index}:note" maxlength="1200" rows="2">${escape(stop.note)}</textarea></label>
      ${stopField(stop,index,'menu','추천 메뉴','maxlength="240"')}
      <label>방문 팁<textarea data-stop="${index}:tips" maxlength="500" rows="2">${escape(stop.tips)}</textarea></label>
      ${index < data.stops.length - 1 ? selectField('다음 장소까지 이동수단', `data-stop="${index}:travelMode"`, stop.travelMode, travelModes) : ''}
      <div class="fields-pair">${stopField(stop,index,'cost','예상 비용 (원)','type="number" min="0" max="100000000"')}${stopField(stop,index,'link','참고 링크','type="url" maxlength="500"')}</div>
      <label class="reservation"><input type="checkbox" data-stop="${index}:reservation" ${stop.reservation ? 'checked' : ''}> 예약 필요</label>
      <div class="editor-fields"><strong>장소 사진</strong>${photos('stop', index, stop.images, limits.stopImages)}</div></div></article>`;
  }
  function resultsHtml() {
    return `<p role="status">${escape(placeStatus)}</p>${placeResults.length ? '<ul class="place-search-results">' + placeResults.map((place, index) => {
      const link = mapLink(place.latitude, place.longitude, place.name);
      return `<li><div><strong>${escape(place.name)}</strong><p>${escape([place.kind, place.address].filter(Boolean).join(' · '))}</p>
        ${link ? `<small>${place.latitude}, ${place.longitude} · <a href="${link}" target="_blank" rel="noopener noreferrer">지도에서 보기</a></small>` : ''}</div>
        <button class="button secondary" type="button" data-add-place="${index}">추가</button></li>`;
    }).join('') + '</ul>' : ''}`;
  }
  const stay = () => data.stops.reduce((sum, stop) => sum + (stop.stayMinutes || 0), 0);
  const routeSummary = () => `예상 시간 <strong>${minutes(stay() + (route?.travelMinutes || 0))}</strong>${route ? ' · 체류 및 도보 이동' : ' · 체류 시간 합계'}${Number.isFinite(route?.distanceMeters) ? ' · ' + (route.distanceMeters / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + 'km' : ''}${canCalculateWalk() ? '' : ' · 도보 외 구간의 소요 시간과 거리는 미확인'}`;
  function itinerary() {
    return `<div class="editor-stops"><section class="editor-card"><header><h2>목적지 추가</h2><small>${data.stops.length}/${limits.stops}곳</small></header>
      <form id="place-search"><label class="sr-only" for="place-mode">검색 대상</label><select id="place-mode" name="mode"><option value="places">장소 검색</option><option value="events" ${searchMode === 'events' ? 'selected' : ''}>공개 행사</option></select>
      <label class="sr-only" for="place-query">장소 또는 행사 이름</label><input type="search" id="place-query" name="q" maxlength="80" value="${escape(placeQuery)}" placeholder="장소 또는 행사 이름" required>
      <button class="button primary" type="submit">검색</button></form><div id="place-results">${resultsHtml()}</div>
      <div class="editor-actions"><button class="button secondary" type="button" data-manual>장소 직접 등록</button><button class="button secondary" type="button" data-map-place="new">지도에서 장소 추가</button></div></section>${data.stops.map(stopCard).join('')}</div>`;
  }
  function issues() {
    const errors = [];
    if (!data.title.trim()) errors.push('코스 제목');
    if (!data.region) errors.push('서울 지역');
    if (!data.themes.length) errors.push('테마');
    if (!data.cover) errors.push('대표 이미지');
    if (data.cost !== null && money(data.cost, 100000000)) errors.push('예상 비용');
    if (data.estimatedMinutes !== null && (!data.estimatedMinutes || money(data.estimatedMinutes, 1440))) errors.push('추천 소요 시간');
    if (data.stops.length < limits.minimumStops) errors.push('목적지 2곳 이상');
    const keys = new Set();
    for (const [index, stop] of data.stops.entries()) {
      const coordinates = stop.latitude !== null && stop.longitude !== null && Math.abs(stop.latitude) <= 90 && Math.abs(stop.longitude) <= 180;
      const key = placeKey(stop);
      if (!stop.name.trim() || !stop.kind.trim() || (!stop.address.trim() && !coordinates)
        || ((stop.latitude === null || stop.longitude === null) && stop.latitude !== stop.longitude)
        || (stop.latitude !== null && !coordinates)
        || (stop.stayMinutes !== null && (money(stop.stayMinutes, 720) || !stop.stayMinutes))
        || (stop.cost !== null && money(stop.cost, 100000000)) || (stop.link && !/^https?:\/\/[^\s]+$/.test(stop.link))
        || keys.has(key) || stop.sourceRef === 'mock') errors.push(`${index + 1}번 목적지 정보 확인`);
      keys.add(key);
    }
    return errors;
  }
  function renderPreview() {
    const body = root.querySelector('#editor-preview');
    if (!body) return;
    const path = value => value ? (urls.get(value) || imageUrl(value)) : '';
    preview(body, { ...data, title: data.title || '제목 없는 코스', author: displayBrandName(author), image: path(data.cover), images: data.images.map(path),
      route, distanceMeters: route?.distanceMeters, duration: stay() + (route?.travelMinutes || 0),
      stops: data.stops.map(stop => ({ ...stop, image: path(stop.images[0]), images: stop.images.map(path) })),
    }, hydrate);
  }
  function render() {
    if (!alive()) return;
    if (!root.querySelector('.editor-workspace')) {
      root.innerHTML = `<section class="frame editor"><div data-edit-heading></div>
        <div class="editor-mobile-view" data-editor-mobile aria-label="지도와 편집 화면">
          <button class="button secondary" type="button" data-editor-mode="split">지도와 편집</button><button class="button secondary" type="button" data-editor-mode="map">지도 전체</button><button class="button secondary" type="button" data-editor-mode="panel">편집 전체</button>
        </div>
        <div class="editor-layout editor-workspace">
          <div class="editor-pane"><label class="editor-sheet-height" for="editor-panel-height">편집 패널 높이 <input type="range" id="editor-panel-height" min="30" max="68" value="${sheetHeight}"></label><div class="editor-form-pane" data-edit-fields></div></div>
          <details class="editor-card editor-map" open><summary>항로 지도</summary>
            <div class="editor-actions editor-map-actions"><button class="button secondary" type="button" data-editor-story disabled>항해 미리보기</button></div>
            <div class="editor-map-pick" hidden><p role="status" data-pick-status></p><button class="button secondary" type="button" data-cancel-pick>위치 지정 취소</button></div>
            <div id="editor-map"></div><p class="editor-map-time" id="editor-map-summary"></p>
          </details>
        </div><div data-edit-footer></div></section>`;
      const mapPanel = root.querySelector('.editor-map');
      mapPanel.addEventListener('toggle', () => { if (mapPanel.open && !mapPanel.hidden) map.fit(); });
      map = mountMap(root.querySelector('#editor-map'), {
        kakaoMapKey: options.kakaoMapKey, tiles: options.tiles,
        onPick: coordinate => applyMapPoint(coordinate),
        onSelect: index => selectStop(index, true),
        onSearchSelect: index => root.querySelector(`[data-add-place="${index}"]`)?.focus(),
      });
    }
    root.querySelector('[data-edit-heading]').innerHTML = `<header class="editor-heading"><div><p class="eyebrow"><img src="/assets/daylog/compass.svg" alt=""> ${BRAND.name} 코스 만들기</p><h1>${steps[current]}</h1></div><p id="draft-status" role="status">${escape(note)}</p></header>
      <nav class="editor-steps" aria-label="제작 단계">${steps.map((step, index) => `<button type="button" data-step="${index}" ${current === index ? 'aria-current="step"' : ''}><span>${index + 1}</span>${step}</button>`).join('')}</nav>
      ${conflict ? '<div class="editor-notice"><button type="button" class="button secondary" data-resolve="server">서버 초안 사용</button><button type="button" class="button secondary" data-resolve="local">이 브라우저 초안으로 덮어쓰기</button></div>' : ''}`;
    root.querySelector('[data-edit-fields]').innerHTML = current === 0 ? basic() : current === 1 ? itinerary() : '<div id="editor-preview"></div>';
    root.querySelector('[data-edit-footer]').innerHTML = `<div class="editor-save-bar"><p id="upload-progress" role="status">${escape(uploadProgress)}</p>${failedUpload ? '<button type="button" class="button secondary" data-retry-upload>사진 업로드 재시도</button>' : ''}
      <div class="editor-bottom">${current ? '<button type="button" class="button secondary" data-back>이전</button>' : ''}
      <button type="button" class="button secondary" data-save>임시 저장</button>
      ${current < 2 ? '<button type="button" class="button primary" data-next>다음 단계</button>' : `<button type="button" class="button primary" data-publish>${liveRevision ? '변경 사항 공개' : '코스 공개'}</button>`}</div></div>`;
    hydrate(root);
    applySheetMode();
    showPickMode();
    renderMapState();
    if (current === 2) renderPreview();
  }
  function applySheetMode() {
    const workspace = root.querySelector('.editor-workspace');
    workspace.classList.toggle('preview-layout', current === 2);
    workspace.dataset.sheetMode = sheetMode;
    workspace.style.setProperty('--editor-pane-height', sheetHeight + 'dvh');
    root.querySelector('.editor-map').hidden = current === 2;
    root.querySelector('[data-editor-mobile]').hidden = current === 2;
    for (const button of root.querySelectorAll('[data-editor-mode]')) button.setAttribute('aria-pressed', String(button.dataset.editorMode === sheetMode));
  }
  function showPickMode() {
    const mode = root.querySelector('.editor-map-pick');
    mode.hidden = pointTarget === undefined;
    mode.querySelector('[data-pick-status]').textContent = pointTarget === 'new'
      ? '추가할 장소를 지도에서 눌러주세요.'
      : `${(pointTarget ?? 0) + 1}번 목적지의 위치를 지도에서 눌러주세요.`;
  }
  function selectStop(index, focus = false) {
    if (!data.stops[index]) return;
    selected = index;
    if (current !== 1) { current = 1; render(); }
    for (const card of root.querySelectorAll('[data-stop-card]')) {
      const active = Number(card.dataset.stopCard) === index;
      card.toggleAttribute('data-selected', active);
      card.querySelector('[data-select-stop]').setAttribute('aria-expanded', String(active));
      card.querySelector('.editor-fields').hidden = !active;
    }
    if (focus) root.querySelector(`[data-select-stop="${index}"]`)?.focus();
    renderMapState();
  }
  function applyMapPoint({ latitude, longitude }) {
    if (pointTarget === undefined || !alive() || inflightUpload) return;
    const target = pointTarget;
    pointTarget = undefined;
    const point = { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
    if (sheetMode === 'map') sheetMode = 'split';
    if (target === 'new') addStop(point);
    else if (data.stops[target]) {
      Object.assign(data.stops[target], point);
      markStopChange();
      root.querySelector(`[data-stop="${target}:latitude"]`)?.focus();
    }
    toast('지도에서 선택한 좌표를 등록했어요.');
  }
  const placeKey = stop => [stop.name, stop.address || [stop.latitude?.toFixed(5), stop.longitude?.toFixed(5)].join(',')].join('|').replace(/\s/g, '').toLowerCase();
  function addStop(place) {
    if (data.stops.length >= limits.stops) return toast(`목적지는 최대 ${limits.stops}곳까지 추가할 수 있어요.`);
    if (place && data.stops.some(stop => placeKey(stop) === placeKey(place))) return toast('이미 추가한 목적지입니다.');
    data.stops.push({ ...stopDefaults(), ...place });
    selected = data.stops.length - 1;
    markStopChange();
    root.querySelector(`[data-stop="${data.stops.length - 1}:name"]`)?.focus();
  }
  function markStopChange() { pointTarget = undefined; changed(); render(); updateMap(); }
  function renderMapState() {
    if (!map || !alive()) return;
    root.querySelector('#editor-map-summary').innerHTML = routeSummary();
    root.querySelector('[data-editor-story]').disabled = !data.stops.some(stop => stop.name.trim());
    map.update({ stops: data.stops.map(stop => ({ ...stop, image: urls.get(stop.images[0]) })), route, selected, searchResults: placeResults });
    for (const stop of data.stops) {
      const path = stop.images[0];
      if (!path || urls.has(path) || mapPhotos.has(path)) continue;
      mapPhotos.add(path);
      localPhoto(path).then(url => { if (url !== fallback) renderMapState(); });
    }
  }
  const canCalculateWalk = () => data.stops.slice(0,-1).every(stop => !stop.travelMode || stop.travelMode === 'walk');
  function updateMap() {
    const coords = data.stops.map(({ latitude, longitude }) => ({ latitude, longitude }));
    const walk = canCalculateWalk();
    const nextKey = JSON.stringify({ coords, walk });
    if (coordsKey !== nextKey) {
      coordsKey = nextKey;
      route = null;
      routeRequest?.abort();
      clearTimeout(routeTimer);
      if (walk && coords.length >= 2 && coords.every(({latitude,longitude}) => Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180)) routeTimer = setTimeout(() => {
        const controller = new AbortController();
        routeRequest = controller;
        call('/route', { method: 'POST', body: { stops: coords }, signal: controller.signal }).then(result => {
          if (!alive() || controller.signal.aborted) return;
          route = result.route;
          renderMapState();
          if (current === 2) renderPreview();
        }).catch(() => {});
      }, 320);
    }
    renderMapState();
  }
  function move(from, to, keyboard = false) {
    if (inflightUpload) return toast('사진 업로드 후 순서를 바꿔주세요.');
    if (from === to || to < 0 || to >= data.stops.length) return;
    const selectedStop = data.stops[selected];
    const [stop] = data.stops.splice(from, 1);
    data.stops.splice(to, 0, stop);
    selected = data.stops.indexOf(selectedStop);
    markStopChange();
    if (keyboard) {
      const buttons = [...root.querySelectorAll(`[data-stop-card="${to}"] [data-order]:not(:disabled)`)];
      (buttons.find(button => button.dataset.order.endsWith(':' + Math.sign(to - from))) || buttons[0])?.focus();
    }
  }
  const photoGroup = (type, index) => type === 'course' ? data.images : data.stops[index]?.images;
  function movePhoto(group, to, focus = false) {
    if (inflightUpload) return;
    const [type, index, ordinal] = group.split(':');
    const from = Number(ordinal), images = photoGroup(type, index);
    if (!images || from === to || !images[from] || to < 0 || to >= images.length) return;
    const [photo] = images.splice(from, 1);
    images.splice(to, 0, photo);
    changed();
    render();
    if (focus) root.querySelector(`[data-photo-card="${type}:${index}:${to}"] [data-photo-move]:not(:disabled)`)?.focus();
  }
  function performDrop(target, item) {
    if (item.stop !== undefined) {
      const card = target?.closest('[data-stop-card]');
      if (card) move(item.stop, Number(card.dataset.stopCard));
    } else {
      const photo = target?.closest('[data-photo-card]')?.dataset.photoCard;
      if (photo && photo.slice(0, photo.lastIndexOf(':')) === item.photo.slice(0, item.photo.lastIndexOf(':'))) {
        movePhoto(item.photo, Number(photo.split(':')[2]));
      }
    }
  }
  function dragItem(target) {
    if (target.dataset.drag !== undefined) return { stop: Number(target.dataset.drag) };
    if (target.dataset.photoDrag !== undefined) return { photo: target.dataset.photoDrag };
    return null;
  }
  function launchStory(trigger) {
    return playStory(trigger, {
      title: data.title || '제목 없는 코스',
      region: options.regions.find(region => region.id === data.region)?.name,
      stops: data.stops.map(stop => ({ ...stop, name: stop.name || '이름 없는 목적지' })),
      cover: data.cover,
      source: 'course',
      route,
      tiles: options.tiles,
      mediaUrl: item => localPhoto(typeof item === 'string' ? item : item.url),
    });
  }
  function showUploadProgress(message) {
    uploadProgress = message;
    const indicator = root.querySelector('#upload-progress');
    if (indicator) indicator.textContent = message;
  }
  async function upload(job) {
    inflightUpload = true;
    failedUpload = undefined;
    render();
    try {
      showUploadProgress('사진을 변환하는 중입니다.');
      job.blob ??= await compress(job.file);
      if (!alive()) return;
      const result = await uploadWebp('/api/daylog/images/' + id + '/' + job.fileId, job.blob,
        window.daylogAuth.token() || access, value => showUploadProgress(`사진 업로드 ${value}%`));
      if (!alive()) return;
      urls.set(result.path, URL.createObjectURL(job.blob));
      if (job.type === 'cover') {
        if (data.cover) readyForDeletion.push(data.cover);
        data.cover = result.path;
      } else (job.type === 'course' ? data.images : job.stop.images).push(result.path);
      changed();
      showUploadProgress('사진을 추가했습니다.');
      toast('사진을 추가했습니다.');
    } catch (error) {
      if (job.blob) failedUpload = job;
      showUploadProgress('사진 업로드 실패');
      if (alive()) toast(error.message || '사진을 열 수 없습니다.');
    } finally { inflightUpload = false; if (alive()) render(); }
  }

  const events = new AbortController();
  const cleanupEditor = () => { events.abort(); dispose(); };
  const on = { signal: events.signal };
  window.addEventListener('beforeunload', event => {
    if (!alive() || (!inflightUpload && version === savedVersion && !conflict)) return;
    event.preventDefault();
    event.returnValue = '';
  }, on);
  root.addEventListener('input', ({ target }) => {
    if (target.id === 'editor-panel-height') {
      sheetHeight = Number(target.value);
      applySheetMode();
      return;
    }
    if (target.name === 'q' || target.name === 'mode') {
      if (target.name === 'q') placeQuery = target.value;
      else searchMode = target.value;
      clearTimeout(searchTimer);
      searchRequest?.abort();
      if (placeQuery.trim().length >= 2) searchTimer = setTimeout(search, 350);
      else {
        placeResults = [];
        placeStatus = '';
        root.querySelector('#place-results').innerHTML = resultsHtml();
        renderMapState();
      }
      return;
    }
    const { field, theme, stop } = target.dataset;
    const value = target.type === 'checkbox' ? target.checked : target.type === 'number' ? integer(target.value) : target.value;
    if (field) data[field] = field === 'tags' ? value.split(',').map(tag => tag.trim().slice(0, 30)).filter(Boolean).slice(0, 12) : value;
    else if (theme) data.themes = value ? [...data.themes, theme] : data.themes.filter(item => item !== theme);
    else if (stop) {
      const [index, key] = stop.split(':');
      data.stops[index][key] = value;
      if (key === 'name') {
        root.querySelector(`[data-stop-name="${index}"]`).textContent = value || '직접 등록한 장소';
        renderMapState();
      }
      if (['latitude','longitude','stayMinutes','travelMode'].includes(key)) updateMap();
    } else return;
    changed();
  }, { signal: events.signal });
  root.addEventListener('change', ({ target }) => {
    if (!target.dataset.upload || !target.files[0] || inflightUpload) return;
    const [type, index] = target.dataset.upload.split(':');
    void upload({ type, stop: data.stops[index], file: target.files[0], fileId: crypto.randomUUID() });
  }, { signal: events.signal });
  async function search() {
    if (current !== 1 || !alive()) return;
    const query = placeQuery.trim();
    if (query.length < 2) return;
    searchRequest?.abort();
    const controller = new AbortController();
    searchRequest = controller;
    const out = root.querySelector('#place-results');
    placeResults = [];
    placeStatus = '검색 중입니다.';
    out.innerHTML = resultsHtml();
    try {
      if (searchMode === 'events') {
        const response = await fetch('/api/events?' + new URLSearchParams({ region: 'seoul', q: query, pageSize: '8', upcoming: '1' }), { signal: controller.signal });
        if (!response.ok) throw new Error('공개 행사를 검색하지 못했습니다.');
        const result = await response.json();
        if (!alive() || controller.signal.aborted) return;
        placeResults = result.events.map(item => ({ name: item.title, kind: '행사', address: item.address || '',
          latitude: item.latitude ?? null, longitude: item.longitude ?? null,
          sourceRef: item.id, link: new URL('/events/' + encodeURIComponent(item.id.replace(/^db:/, '')), location.origin).href }));
        placeStatus = placeResults.length ? '' : '검색 결과가 없습니다.';
      } else {
        const result = await call('/places?' + new URLSearchParams({ q: query }), { signal: controller.signal });
        if (!alive() || controller.signal.aborted) return;
        placeResults = result.places;
        placeStatus = result.source === 'mock' ? '장소 검색 미연결 · 실제 목적지는 직접 등록해주세요.'
          : placeResults.length ? '' : '검색 결과가 없습니다.';
      }
    } catch (error) { if (!controller.signal.aborted) placeStatus = error.message; }
    if (alive() && !controller.signal.aborted && current === 1) {
      root.querySelector('#place-results').innerHTML = resultsHtml();
      renderMapState();
      if (placeResults.some(item => Number.isFinite(item.latitude) && Number.isFinite(item.longitude))) map.fit();
    }
  }
  root.addEventListener('submit', event => {
    if (event.target.id !== 'place-search') return;
    event.preventDefault();
    clearTimeout(searchTimer);
    if (placeQuery.trim().length < 2) {
      placeStatus = '장소 이름이나 주소를 두 글자 이상 입력해주세요.';
      root.querySelector('#place-results').innerHTML = resultsHtml();
      return;
    }
    void search();
  }, { signal: events.signal });
  for (const type of ['dragstart','dragover','drop','dragend']) root.addEventListener(type, event => {
    if (type === 'dragstart') {
      const item = dragItem(event.target);
      if (!item || inflightUpload) { event.preventDefault(); return; }
      drag = item;
      event.dataTransfer.setData('text/plain', String(drag.stop ?? drag.photo));
      event.dataTransfer.effectAllowed = 'move';
    }
    if (drag && (type === 'dragover' || type === 'drop')) event.preventDefault();
    if (drag && type === 'drop') { performDrop(event.target, drag); drag = undefined; }
    if (type === 'dragend') drag = undefined;
  }, { signal: events.signal });
  root.addEventListener('pointerdown', event => {
    const item = dragItem(event.target);
    if (event.pointerType !== 'touch' || !item || inflightUpload) return;
    touchDrag = { item, pointerId: event.pointerId };
    event.target.setPointerCapture(event.pointerId);
  }, on);
  root.addEventListener('pointerup', event => {
    if (touchDrag?.pointerId !== event.pointerId) return;
    performDrop(document.elementFromPoint(event.clientX, event.clientY), touchDrag.item);
    touchDrag = undefined;
  }, on);
  root.addEventListener('pointercancel', () => { touchDrag = undefined; }, on);
  root.addEventListener('click', async event => {
    const action = event.target.closest('button')?.dataset;
    if (!action) return;
    if ('step' in action || 'next' in action || 'back' in action) {
      if (inflightUpload || savingPublication) return toast('현재 작업이 끝날 때까지 기다려주세요.');
      current = Number(action.step ?? current + ('next' in action ? 1 : -1));
      sheetMode = 'split';
      pointTarget = undefined;
      render(); updateMap();
      root.querySelector('[aria-current="step"]')?.focus();
    }
    if (action.editorMode) {
      sheetMode = action.editorMode;
      applySheetMode();
      if (sheetMode !== 'panel') { root.querySelector('.editor-map').open = true; map.fit(); }
    }
    if ('editorStory' in action) void launchStory(event.target.closest('button'));
    if ('selectStop' in action) selectStop(Number(action.selectStop));
    if ('cancelPick' in action) { pointTarget = undefined; showPickMode(); root.querySelector(`[data-map-place="${selected}"]`)?.focus(); }
    if ('mapPlace' in action) {
      pointTarget = action.mapPlace === 'new' ? 'new' : Number(action.mapPlace);
      if (sheetMode === 'panel') { sheetMode = 'split'; applySheetMode(); }
      const panel = root.querySelector('.editor-map');
      panel.open = true;
      showPickMode();
      panel.scrollIntoView({ block: 'nearest' });
      root.querySelector('[data-cancel-pick]')?.focus({preventScroll:true});
    }
    if ('save' in action) try { await save(); } catch (error) { toast(error.message); }
    if ('manual' in action && !inflightUpload) addStop();
    if (action.geocode !== undefined) {
      const stop = data.stops[Number(action.geocode)];
      if (!stop?.address?.trim()) return toast('주소를 먼저 입력해주세요.');
      const control = event.target.closest('button');
      control.disabled = true;
      try {
        // Government geocoder (VWorld); its results may be stored with the course.
        const { result, source } = await call('/places/geocode?address=' + encodeURIComponent(stop.address.trim()));
        if (!alive()) return;
        if (source === 'none') return toast('주소 확인 서비스가 아직 설정되지 않았어요. 좌표는 비워두거나 직접 입력할 수 있어요.');
        if (!result) return toast('주소를 찾지 못했어요. 도로명주소로 다시 입력해주세요.');
        Object.assign(stop, { address: result.address, latitude: result.latitude, longitude: result.longitude });
        markStopChange();
        toast('주소와 좌표를 확인했어요.');
      } catch (error) { toast(error.message); }
      finally { if (control.isConnected) control.disabled = false; }
    }
    if ('addPlace' in action && !inflightUpload) {
      const selected = placeResults[Number(action.addPlace)];
      if (selected) addStop(selected);
    }
    if (action.order) { const [index, delta] = action.order.split(':').map(Number); move(index, index + delta, true); }
    if (action.photoMove) {
      const [type,index,ordinal,delta] = action.photoMove.split(':');
      movePhoto(`${type}:${index}:${ordinal}`, Number(ordinal) + Number(delta), true);
    }
    if ('deleteStop' in action && !inflightUpload) {
      const deleted = Number(action.deleteStop);
      const [removed] = data.stops.splice(deleted, 1);
      if (selected === deleted) selected = Math.min(deleted, data.stops.length - 1);
      else if (selected > deleted) selected--;
      if (failedUpload?.stop === removed) failedUpload = undefined;
      readyForDeletion.push(...removed.images);
      markStopChange();
      root.querySelector('[data-manual]')?.focus();
    }
    if (action.removeImage && !inflightUpload) {
      const [type, index, ordinal] = action.removeImage.split(':');
      if (type === 'cover') { readyForDeletion.push(data.cover); data.cover = ''; }
      else readyForDeletion.push(...(type === 'course' ? data.images : data.stops[index].images).splice(Number(ordinal), 1));
      changed(); render();
    }
    if ('retryUpload' in action && failedUpload && !inflightUpload) void upload(failedUpload);
    if (action.resolve) {
      try {
        const server = await call(endpoint);
        if (!alive()) return;
        revision = server.revision;
        liveRevision = server.liveRevision;
        if (action.resolve === 'server') {
          data = mergeDraft(server.data);
          selected = data.stops.length ? 0 : -1;
          savedVersion = version;
          mark('서버 초안을 불러왔습니다.');
        } else changed();
        conflict = false;
        persist(); render(); updateMap();
        if (action.resolve === 'local') await save();
      } catch (error) { toast(error.message); }
    }
    if ('publish' in action && !savingPublication && !inflightUpload && !conflict) {
      const errors = issues();
      if (errors.length) return mark('공개 전 확인해주세요 · ' + errors.join(', '));
      savingPublication = true;
      event.target.closest('button').disabled = true;
      try {
        const result = await save(true);
        if (alive() && result) {
          await cleanup();
          try {
            if (read(activeKey) === id) localStorage.removeItem(activeKey);
            localStorage.removeItem(localKey);
          } catch { /* The server holds the published version. */ }
          location.assign('/courses/' + result.slug);
        }
      } catch (error) { toast(error.message); }
      finally { savingPublication = false; if (alive()) render(); }
    }
  }, { signal: events.signal });
  render();
  updateMap();
  // A place chosen from the home recommendations ("코스에 추가") arrives through sessionStorage.
  try {
    const pending = JSON.parse(sessionStorage.getItem('daylog:pending-stop') || 'null');
    sessionStorage.removeItem('daylog:pending-stop');
    if (pending && typeof pending.name === 'string') {
      const coordinate = value => Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : null;
      addStop({ name: pending.name.slice(0, 160), kind: String(pending.kind || '').slice(0, 60), address: String(pending.address || '').slice(0, 250),
        latitude: coordinate(pending.latitude), longitude: coordinate(pending.longitude) });
      toast('추천 장소를 목적지에 추가했어요.');
    }
  } catch { /* Storage can be unavailable in private browsing. */ }
  return cleanupEditor;
}
