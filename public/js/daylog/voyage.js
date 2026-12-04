import { track } from '../sailro/track.js';
import { BRAND } from '../brand.js';
import { request } from './api.js';
import { limits, imageTypes, voyagePhotoUrl } from './config.js';
import { compress, uploadWebp } from './image.js';
import { directionsLink, mountMap } from './map.js';
import { boatImage, replayVoyageMap, voyageMap } from './voyage-map.js';
import { addJournalPicture } from './journal-card.js';
import { closeStory, playStory } from './story-launch.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[ch]);
const fallback = '/assets/daylog/photo-fallback.svg';
const badge = value => `<span class="badge">${escape(value)}</span>`;
const labels = { pending: '방문 전', visited: '방문 완료', skipped: '건너뜀', in_progress: '진행 중', paused: '일시 중단', completed: '완료', abandoned: '종료' };
const placeVerification = { verified: 'GPS 현장 인증', manual: '수동 방문 기록', unavailable: '위치 확인 불가', photo: '사진 방문 기록' };
const outcomeName = outcome => outcome === 'full' ? '전체 완주' : '부분 탐험';
const dateText = value => value ? new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', dateStyle:'long' }).format(new Date(value)) : '';
const timeText = value => new Intl.DateTimeFormat('ko-KR', { timeZone:'Asia/Seoul', timeStyle:'short' }).format(new Date(value));
const duration = seconds => seconds < 60 ? '1분 미만' : `${seconds >= 3600 ? Math.floor(seconds / 3600) + '시간 ' : ''}${Math.floor(seconds / 60) % 60}분`;
const photo = (id, file, publicImage) => publicImage
  ? `<img src="${voyagePhotoUrl(id, file, true)}" alt="항해에서 남긴 사진" loading="lazy">`
  : `<img src="${fallback}" data-voyage-image="${escape(file)}" alt="항해에서 남긴 사진" loading="lazy">`;
const button = (label, data, primary = false, disabled = false) =>
  `<button type="button" class="button ${primary ? 'primary' : 'secondary'}" ${data}${disabled ? ' disabled' : ''}>${label}</button>`;

export function boatPanel(account) {
  return `<section class="boat-panel"><div class="boat-display">${boatImage(account.boat.design,account.boat.equipment)}</div><div><h2>나의 배</h2>
    <p class="boat-title">${escape(account.boat.name)}</p><p>첫 출항 준비 · ${dateText(account.boat.createdAt)}</p>
    <dl class="voyage-stats"><div><dt>전체 항해</dt><dd>${account.started}회</dd></div><div><dt>완주</dt><dd>${account.full}회</dd></div></dl>
    <form id="boat-form" class="editor-fields"><label>배 이름<input name="name" maxlength="40" value="${escape(account.boat.name)}" required></label>
    <label>디자인<select name="design"><option value="ocean">오션 블루</option><option value="white" ${account.boat.design === 'white' ? 'selected' : ''}>클라우드 화이트</option></select></label>
    <button type="submit" class="button primary">배 저장</button></form></div></section>`;
}
export function voyageList(items, journals = false) {
  return items.length ? `<ul class="log-list">${items.map(item => `<li><div>${badge(item.outcome ? outcomeName(item.outcome) : labels[item.status])}
    <h2>${escape(item.title)}</h2><p>${item.visited}/${item.total}곳 · ${dateText(item.startedAt)}${journals ? ' · ' + (item.journalPublished ? '공개' : '비공개') : ''}</p></div>
    <a class="button secondary" href="/voyages/${item.id}${journals ? '?view=journal' : ''}">${journals ? '항해일지 보기' : item.outcome ? '항해 결과 보기' : '항해 이어서 하기'}</a></li>`).join('')}</ul>`
    : '<p class="voyage-blank">아직 해당하는 기록이 없어요.</p>';
}

async function shareJournal(id, title, native) {
  const url = new URL('/journals/' + id, location.origin).href;
  if (native && navigator.share) return navigator.share({ title, url });
  if (navigator.clipboard) return navigator.clipboard.writeText(url);
  window.prompt('공개 항해일지 URL', url);
}
function journalHtml(journal, regionName, publicImage) {
  const stops = journal.stops;
  const visited = stops.filter(stop => stop.status === 'visited').length;
  const count = stops.reduce((sum, stop) => sum + stop.photos.length, 0);
  return `<article class="journal-album">
    <header class="journal-cover"><div class="journal-hero-image">${journal.cover ? photo(journal.id, journal.cover, publicImage) : boatImage(journal.boat.design,journal.boat.equipment)}</div>
    <div class="journal-heading"><p class="eyebrow">${BRAND.name} 항해일지</p><h1>${escape(journal.title)}</h1>
    <p class="subhead">${escape(regionName || '서울')} · ${dateText(journal.date)} · ${escape(journal.boat.name)}</p>
    ${journal.introduction ? `<p class="journal-note">${escape(journal.introduction)}</p>` : ''}
    <div class="journal-badges">${badge(outcomeName(journal.outcome))}${badge(`${visited}/${stops.length}곳 방문`)}${badge(duration(journal.activeSeconds))}${badge(`사진 ${count}장`)}</div>
    <img class="journal-stamp" src="/assets/daylog/stamp.svg" alt="항해 완료 스탬프"></div></header>
    <p class="journal-source">원본 코스 · ${journal.courseSlug ? `<a class="text-link" href="/courses/${encodeURIComponent(journal.courseSlug)}">${escape(journal.courseTitle)}</a>` : escape(journal.courseTitle)}</p>
    ${journalRoute(stops, journal.boat)}
    <ol class="journal-stops">${stops.map(stop => `<li><header><span class="editor-marker">${stop.position}</span><h2>${escape(stop.name)}</h2>${badge(labels[stop.status])}</header>
    ${stop.photos.length ? `<div class="journal-photos">${stop.photos.map(file => photo(journal.id, file, publicImage)).join('')}</div>` : ''}
    ${stop.visitNote ? `<p class="journal-note">${escape(stop.visitNote)}</p>` : ''}</li>`).join('')}</ol></article>`;
}

function journalRoute(stops, boat, previous, destination = stops.length) {
  const ordered = [...stops].sort((a,b) => a.position-b.position);
  return `<section class="voyage-panel journal-route"><header class="voyage-map-head"><h2>항해 경로</h2>
    <div class="editor-actions">${button('나의 항해 다시보기','data-sail-replay',true)}
    ${button('항로 재생','data-replay')}</div></header>${voyageMap(ordered,boat,destination,previous,destination).html}
    <p class="voyage-hint" role="status" data-replay-status></p></section>`;
}

function playJournalStory(trigger, journal, region, publicImage, options = {}) {
  const routePositions = new Map(journal.plan?.map(point => [point.position, point.coords]));
  const stops = [...journal.stops].sort((a,b) => a.position-b.position).map(stop => {
    const coordinates = routePositions.get(stop.position);
    return coordinates ? { ...stop, longitude:coordinates[0], latitude:coordinates[1] } : stop;
  });
  return playStory(trigger,{
    source:'voyage', title:journal.title, stops, region, boat:journal.boat, route:options.route, tiles:options.tiles,
    loadRoute:publicImage && stops.length>1 && stops.every(stop => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude))
      ? signal => request('/journals/' + encodeURIComponent(journal.id) + '/route', {
        signal:AbortSignal.any([signal,AbortSignal.timeout(2500)]) }).then(data => data.route).catch(() => null)
      : undefined,
    mediaUrl:async (item, _stop, { signal } = {}) => {
      const file = typeof item === 'string' ? item : item.url;
      if (!/^[0-9a-f-]{36}$/i.test(file || '')) return null;
      const path = voyagePhotoUrl(journal.id,file,publicImage);
      if (publicImage) return path;
      const token = window.daylogAuth?.token();
      if (!token) return null;
      const response = await fetch(path,{ headers:{ Authorization:'Bearer '+token }, signal });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (signal?.aborted) return null;
      const url = URL.createObjectURL(blob);
      return { url, cleanup:() => URL.revokeObjectURL(url) };
    },
    onAction:options.onAction || (() => trigger.closest('.journal-route')?.scrollIntoView({block:'start'})),
    onShare:publicImage ? () => shareJournal(journal.id,journal.title,Boolean(navigator.share)).catch(() => {}) : undefined,
  });
}

export function mountPublicJournal(root, journal, regionName, toast) {
  root.innerHTML = `<section class="frame voyage-page">${journalHtml(journal, regionName, true)}
    <div class="editor-bottom">${button('URL 복사','data-journal-copy')}${navigator.share ? button('공유','data-journal-share') : ''}</div></section>`;
  addJournalPicture(root.querySelector('.voyage-page'),journal,regionName,true);
  root.querySelector('[data-replay]').addEventListener('click', event => replayVoyageMap(event.currentTarget));
  const story = root.querySelector('[data-sail-replay]');
  story.textContent = '공개 항해 스토리 보기';
  story.addEventListener('click', () => playJournalStory(story,journal,regionName,true));
  for (const control of root.querySelectorAll('[data-journal-copy],[data-journal-share]')) control.addEventListener('click', async () => {
    try { await shareJournal(journal.id, journal.title, 'journalShare' in control.dataset); toast('공유 링크를 준비했습니다.'); }
    catch (error) { if (error.name !== 'AbortError') window.prompt('공개 항해일지 URL', new URL('/journals/' + journal.id, location.origin).href); }
  });
}

const geo = () => new Promise(resolve => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition(result => {
    const { latitude, longitude, accuracy } = result.coords;
    resolve({ latitude, longitude, accuracy });
  }, () => resolve(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
});

export async function mountVoyage({ root, id, userId, options, isCurrent, toast }) {
  const lifetime = new AbortController();
  const active = () => isCurrent() && !lifetime.signal.aborted;
  const call = (path, settings) => request('/voyages/' + id + path, { ...settings, signal: lifetime.signal });
  const localKey = 'daylog:voyage-visits:' + userId + ':' + id;
  const urls = new Map(), pendingUrls = new Map(), coordinates = new Map();
  let photoObserver;
  let visits = {};
  try {
    const value = JSON.parse(localStorage.getItem(localKey) || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) visits = value;
  } catch { /* Start from the server record. */ }
  let voyage, selected, chartMode = options.kakaoMapKey ? 'geo' : 'story', previousBoat, photoDestination, route;
  let mapHost, geographicMap;
  const failedUploads = new Map();
  let flushing = false, conflicts = false, timer, loadingPhoto = false, actionBusy = false;
  let mode = new URLSearchParams(location.search).get('view') === 'journal' ? 'journal' : 'voyage';
  let journalDraft, actionError = '', notice = '', rewards=[];
  const saveNotice = text => { notice = text; const label = root.querySelector('#voyage-notice'); if (label && active()) label.textContent = text; };
  const cleanup = () => {
    closeStory();
    geographicMap?.dispose();
    lifetime.abort();
    clearTimeout(timer);
    photoObserver?.disconnect();
    for (const value of urls.values()) URL.revokeObjectURL(value);
  };
  function persist() {
    try {
      if (Object.keys(visits).length) localStorage.setItem(localKey, JSON.stringify(visits));
      else localStorage.removeItem(localKey);
      return true;
    } catch { return false; }
  }
  function loadPhoto(img) {
    const file = img.dataset.voyageImage;
    if (urls.has(file)) { img.src = urls.get(file); return; }
    if (!pendingUrls.has(file)) pendingUrls.set(file, fetch(voyagePhotoUrl(id, file), {
      headers: { Authorization: 'Bearer ' + window.daylogAuth.token() }, signal: lifetime.signal,
    }).then(async response => {
      if (!response.ok || !active()) return fallback;
      const blob = await response.blob();
      if (!active()) return fallback;
      const url = URL.createObjectURL(blob);
      urls.set(file, url);
      return url;
    }).catch(() => fallback).finally(() => pendingUrls.delete(file)));
    pendingUrls.get(file).then(url => { if (active() && img.isConnected) img.src = url; });
  }
  function hydrate() {
    photoObserver?.disconnect();
    const images = root.querySelectorAll('[data-voyage-image]');
    if (!window.IntersectionObserver) { for (const img of images) loadPhoto(img); return; }
    photoObserver ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        photoObserver.unobserve(entry.target);
        loadPhoto(entry.target);
      }
    }, { rootMargin:'220px' });
    for (const img of images) {
      if (urls.has(img.dataset.voyageImage)) loadPhoto(img);
      else photoObserver.observe(img);
    }
  }
  const pickStop = (position = selected) => voyage.stops.find(stop => stop.position === position);
  const next = () => voyage.stops.find(stop => stop.status === 'pending');
  const regionName = () => options.regions.find(item => item.id === voyage.region)?.name;
  const netStatus = () => Object.keys(visits).length > 0;
  try {
    voyage = await call('');
    if (!active()) return cleanup;
    selected = next()?.position || voyage.stops.at(-1).position;
  } catch (error) {
    if (active()) root.innerHTML = `<section class="frame simple-page"><h1>코스 진행을 열 수 없어요</h1><p>${escape(error.message)}</p><a class="button secondary" href="/my-log?tab=voyages">마이로그</a></section>`;
    return cleanup;
  }
  if (voyage.status !== 'completed') mode = 'voyage';
  const photoPolicy = voyage.visitPolicy === 'photo';
  const gpsEnabled = voyage.gpsEnabled === true;
  const recordPhotos = () => photoPolicy && voyage.status !== 'abandoned';

  function journalData(fields = voyage.journal) {
    const { startedAt, title, stops, ...rest } = voyage;
    return { ...rest, date: startedAt, courseTitle: title, ...fields,
      stops: [...stops].sort((a,b) => (a.visitedAt || 'z').localeCompare(b.visitedAt || 'z') || a.position - b.position) };
  }

  function uploadHtml(stop) {
    const files = stop.photos;
    const failedPhoto = failedUploads.get(stop.position)?.[0];
    return `<section class="voyage-photos"><h3>나의 방문 사진</h3>
      ${files.length ? `<div class="voyage-photo-grid">${files.map((file, index) => `<figure>${photo(id,file,false)}
        <div>${button('↑',`data-photo-move="${index}:-1" aria-label="사진 앞으로"`,false,index===0)}
        ${button('↓',`data-photo-move="${index}:1" aria-label="사진 뒤로"`,false,index===files.length-1)}
        ${button('삭제',`data-photo-delete="${file}"`)}</div></figure>`).join('')}</div>` : ''}
      ${stop.pendingPhotos.filter(file => file !== failedPhoto?.id).map(file => `<p class="voyage-pending">완료하지 못한 업로드 ${button('취소',`data-photo-delete="${file}"`)}</p>`).join('')}
      ${files.length + stop.pendingPhotos.length < limits.voyageStopImages ? `<div class="voyage-upload"><label>갤러리 사진 선택<input type="file" id="voyage-file" accept="${imageTypes.join(',')}" ${photoPolicy ? 'multiple' : ''} ${loadingPhoto || failedPhoto ? 'disabled' : ''}></label>
      <label>사진 찍기<input type="file" id="voyage-camera" accept="image/*" capture="environment" ${loadingPhoto || failedPhoto ? 'disabled' : ''}></label></div>` : ''}
      <p class="voyage-hint">${photoPolicy ? '위치 권한 없이 방문 사진을 올릴 수 있어요. 서버에 저장되면 방문 완료로 기록돼요. ' : ''}장소당 최대 ${limits.voyageStopImages}장.</p>
      <p class="voyage-hint">${voyage.journal?.published ? '이 항해일지는 공개 상태예요. 새 방문 사진도 공개돼요.' : '항해일지를 공개하기 전까지 사진은 비공개예요.'}</p>
      ${failedPhoto ? `<div class="editor-actions">${button('사진 업로드 재시도','data-photo-retry')}${button('업로드 취소',`data-photo-delete="${failedPhoto.id}"`)}</div>` : ''}
      <div id="voyage-photo-preview"></div><p id="voyage-upload-status" role="status"></p></section>`;
  }

  function progressHtml() {
    const stop = pickStop();
    const pending = visits[stop.position];
    const editable = voyage.status === 'in_progress' || recordPhotos();
    const analysisOnly = !editable && voyage.status !== 'paused';
    const resolved = voyage.stops.filter(item => item.status !== 'pending').length;
    const other = voyage.stops.find(item => item.position !== selected && item.status === 'pending');
    const map = voyageMap(voyage.stops, voyage.boat, selected, previousBoat, photoDestination);
    previousBoat = map.active;
    const point = directionsLink(stop);
    const reference = /^https?:\/\//i.test(stop.link || '') ? escape(stop.link) : '';
    const chapter = `<section class="voyage-panel voyage-current"><p class="eyebrow">목적지 ${stop.position} / ${voyage.total}</p><h2>${escape(stop.name)}</h2>
      <div class="tag-row">${badge(stop.kind)}${badge(labels[pending?.status || stop.status])}${stop.verification ? badge(placeVerification[stop.verification]) : ''}${photoPolicy && stop.verification === 'verified' && stop.photos.length ? badge(placeVerification.photo) : ''}</div>
      ${stop.address ? `<p>${escape(stop.address)}</p>` : ''}
      ${stop.visitTime || stop.stayMinutes ? `<p class="voyage-hint">${escape(stop.visitTime || '시간 미정')}${stop.stayMinutes ? ' · 체류 ' + escape(stop.stayMinutes) + '분' : ''}</p>` : ''}${stop.note ? `<p class="voyage-hint">${escape(stop.note)}</p>` : ''}
      ${point ? `<p><a class="text-link" href="${point}" target="_blank" rel="noopener noreferrer">외부 지도에서 확인</a></p>` : ''}
      ${reference ? `<p><a class="text-link" href="${reference}" target="_blank" rel="noopener noreferrer">장소 참고 링크</a></p>` : ''}
      ${stop.visitedAt ? `<p class="voyage-hint">${photoPolicy ? '사진 기록' : '방문'} ${dateText(stop.visitedAt)} ${timeText(stop.visitedAt)}</p>` : ''}
      <label class="voyage-note-label" for="visit-note">나의 기록<textarea id="visit-note" maxlength="1200" rows="3" ${editable && !loadingPhoto ? '' : 'readonly'} placeholder="이 장소에서 기억하고 싶은 순간을 남겨보세요.">${escape(pending?.note ?? stop.visitNote)}</textarea></label>
      ${editable && !photoPolicy ? `<div class="voyage-visit-actions">${button(stop.status === 'visited' ? '방문 기록 저장' : '방문 완료','data-visit="visited"',true)}
      ${gpsEnabled ? button('위치 확인 후 방문','data-gps') : ''}${button('건너뛰기','data-visit="skipped"')}${stop.status !== 'pending' || pending ? button('방문 전으로 변경','data-visit="pending"') : ''}</div>` : ''}
      ${recordPhotos() && gpsEnabled && stop.status === 'visited' ? button('GPS 현장 인증 추가','data-gps') : ''}
      ${analysisOnly ? '' : uploadHtml(stop)}
      ${other ? `<button type="button" class="button secondary next-destination" data-stop="${other.position}">다음 목적지 · ${escape(other.name)}</button>` : ''}</section>`;
    return `<div class="voyage-layout"><div class="voyage-left"><section class="voyage-panel">
      <header class="voyage-map-head"><h2>코스 진행</h2><div class="editor-actions">${button('코스 지도','data-map="story" aria-pressed="' + (chartMode==='story') + '"')}${button('실제 지도','data-map="geo" aria-pressed="' + (chartMode==='geo') + '"')}</div></header>
      ${chartMode==='geo' ? '<div data-voyage-geo></div>' : map.html}
      <label class="voyage-progress">진행률 <progress value="${resolved}" max="${voyage.total}"></progress><span>${resolved}/${voyage.total}곳 기록</span></label></section>
      <section class="voyage-panel"><h2>전체 목적지</h2><ol class="voyage-stop-list">${voyage.stops.map(item => `<li><button type="button" data-stop="${item.position}" aria-current="${item.position === selected}"><span class="editor-marker">${item.position}</span><strong>${escape(item.name)}</strong>${badge(labels[visits[item.position]?.status || item.status])}</button></li>`).join('')}</ol></section></div>
      <div class="voyage-right">${chapter}<section class="voyage-panel voyage-controls"><h2>진행 관리</h2>
      ${mode === 'photos' ? button('결과로 돌아가기','data-view="voyage"') : !analysisOnly ? `${button(voyage.status === 'paused' ? '다시 진행하기' : '일시 중단',`data-voyage-state="${voyage.status === 'paused' ? 'in_progress' : 'paused'}"`,voyage.status==='paused')}
      ${photoPolicy ? '<p>모든 장소의 방문 사진이 저장되면 항해가 자동으로 완료돼요.</p>' : button('코스 완료','data-voyage-state="completed"',true,voyage.status==='paused' || Boolean(next()) || netStatus())}
      ${button('코스 끝내기','data-voyage-state="abandoned"')}` : '<p>종료된 항해입니다. 남긴 기록을 다시 볼 수 있어요.</p>'}
      </section></div></div>`;
  }

  async function loadRewards() {
    if (voyage.status!=='completed') return;
    try {
      const account=await request('/community/account',{signal:lifetime.signal});
      if (!active())return;
      const earned=new Date(voyage.finishedAt).getTime();
      const fresh=item=>item.acquiredAt&&Math.abs(new Date(item.acquiredAt).getTime()-earned)<3000;
      rewards=[
        ...account.stamps.filter(item=>item.voyageId===id).map(item=>item.name+' 스탬프'),
        ...account.achievements.filter(fresh).map(item=>item.name),
        ...account.items.filter(item=>item.owned&&item.reason!=='기본 지급'&&fresh(item)).map(item=>item.name),
      ];
      if(rewards.length&&mode==='voyage') render();
    } catch { /* Phase 3 remains available before the collection migration. */ }
  }
  function completeHtml() {
    return `<section class="voyage-panel voyage-complete"><img src="/assets/daylog/stamp.svg" alt="항해 완료 스탬프">
      <p class="eyebrow">${outcomeName(voyage.outcome)}</p><h2>한 번의 항해를 마쳤어요</h2>
      <dl class="voyage-stats"><div><dt>방문</dt><dd>${voyage.visited}/${voyage.total}곳</dd></div><div><dt>항해 시간</dt><dd>${duration(voyage.activeSeconds)}</dd></div><div><dt>사진</dt><dd>${voyage.photos}장</dd></div></dl>
      ${button('기록 열기','data-view="journal"',true)}
      ${photoPolicy ? button('방문 사진 편집','data-view="photos"') : ''}</section>
      ${journalRoute(voyage.stops,voyage.boat,previousBoat,photoDestination)}
      ${rewards.length?`<section class="community-panel voyage-rewards" aria-live="polite"><h2>이번 항해의 보상</h2><div class="tag-row">${rewards.map(badge).join('')}</div>
      <a class="text-link" href="/collection">탐험 도감과 업적 보기</a></section>`:''}
      <section class="voyage-panel"><h2>방문 기록</h2><ul class="log-list">${voyage.stops.map(stop => `<li><div><strong>${escape(stop.name)}</strong>${stop.visitNote ? `<p>${escape(stop.visitNote)}</p>` : ''}</div>${badge(labels[stop.status])}</li>`).join('')}</ul></section>`;
  }

  function journalEditor() {
    const saved = voyage.journal;
    const draft = journalDraft || saved;
    const list = voyage.stops.flatMap(stop => stop.photos.map((id,index) => ({ id, label: stop.name + ' · 사진 ' + (index + 1) })));
    if (mode === 'preview') return `<div class="editor-bottom">${button('편집으로 돌아가기','data-view="journal"')}
      ${button(saved.published ? '공개본에 반영' : '이 내용 공개','data-journal-publish',true)}</div>${journalHtml(journalData(draft), regionName(), false)}`;
    return `<section class="voyage-panel"><header class="voyage-map-head"><h2>항해일지 편집</h2>${badge(saved.published ? '공개' : '비공개')}</header>
      <form id="journal-form" class="editor-fields"><label>항해 제목<input name="title" value="${escape(draft.title)}" maxlength="100" required></label>
      <label>소개<textarea name="introduction" rows="3" maxlength="2000">${escape(draft.introduction)}</textarea></label>
      <label>대표 사진<select name="cover"><option value="">배 일러스트 사용</option>${list.map(file => `<option value="${file.id}" ${file.id===draft.cover ? 'selected' : ''}>${escape(file.label)}</option>`).join('')}</select></label>
      <div class="editor-actions"><button class="button secondary" type="submit">변경 저장</button>${button('공개 전 미리보기','data-view="preview"',true)}
      ${saved.published ? `${button('비공개로 전환','data-journal-private')} <a class="button secondary" href="/journals/${id}">공개 일지 보기</a>` : ''}</div></form></section>
      ${journalHtml(journalData(saved), regionName(), false)}`;
  }

  function render() {
    if (!active()) return;
    const old = root.querySelector('#visit-note');
    const selection = old && old === document.activeElement ? [old.selectionStart,old.selectionEnd] : null;
    const album = ['journal','preview'].includes(mode) && voyage.status === 'completed';
    root.innerHTML = `<div class="frame voyage-page">
      <header class="voyage-title"><div><p class="eyebrow">${BRAND.name} · 나의 항해</p><${album ? 'p' : 'h1'}${album ? ' class="voyage-album-caption"' : ''}>${escape(voyage.title)}</${album ? 'p' : 'h1'}>
      <p>${escape(voyage.boat.name)} · ${badge(labels[voyage.status])}${voyage.scheduleDate ? ' · 일정 ' + escape(voyage.scheduleDate) : ''}${voyage.expectedMinutes ? ' · 예상 ' + voyage.expectedMinutes + '분' : ''}</p></div>${boatImage(voyage.boat.design,voyage.boat.equipment)}</header>
      <div class="voyage-feedback"><p id="voyage-notice" role="status">${escape(notice)}</p>
      ${netStatus() ? button('기록 다시 저장','data-visit-retry') : ''}
      ${conflicts ? `${button('서버 기록 사용','data-conflict="server"')}${button('내 기록 다시 적용','data-conflict="local"')}` : ''}</div>
      ${actionError ? `<p class="voyage-error" role="alert">${escape(actionError)}</p>` : ''}
      ${album ? `${button('결과로 돌아가기','data-view="voyage"')}${journalEditor()}` : voyage.status==='completed' && mode !== 'photos' ? completeHtml() : progressHtml()}</div>`;
    const target = root.querySelector('[data-voyage-geo]');
    if (target) {
      if (!mapHost) mapHost = document.createElement('div');
      target.append(mapHost);
      geographicMap ??= mountMap(mapHost,{
        kakaoMapKey:options.kakaoMapKey,tiles:options.tiles,onSelect:index => {
          if (voyage.stops[index]) { selected = voyage.stops[index].position; render(); }
        },
      });
      geographicMap.update({ stops:voyage.stops,route,selected:selected-1 });
    }
    hydrate();
    if (album && mode === 'journal') addJournalPicture(root.querySelector('.voyage-page'),journalData(),regionName(),false);
    if (selection) { const field = root.querySelector('#visit-note'); field?.focus({ preventScroll:true }); field?.setSelectionRange(...selection); }
  }

  function queueVisit(status, note, locate = false, measured = null, position = selected) {
    const stop = pickStop(position);
    const prior = visits[position];
    if (prior) coordinates.delete(prior.write);
    const write = crypto.randomUUID();
    if (measured) coordinates.set(write, measured);
    visits[position] = { status, note, revision: prior?.revision ?? stop.revision, write, locate };
    saveNotice(persist() ? '이 기기에 저장됨 · 서버 동기화 대기 중' : '기기 저장 공간이 부족합니다. 페이지를 열어둔 채 다시 시도해주세요.');
    clearTimeout(timer);
    if (!conflicts) timer = setTimeout(() => void flushVisits(), 650);
  }
  async function flushVisits() {
    if (flushing || loadingPhoto || conflicts || !active()) return;
    if (!navigator.onLine) { saveNotice('오프라인 · 연결되면 방문 기록을 다시 저장합니다.'); return; }
    flushing = true;
    try {
      while (active() && netStatus()) {
        const [position, job] = Object.entries(visits)[0];
        const measurement = coordinates.get(job.write);
        coordinates.delete(job.write);
        saveNotice('서버에 방문 기록을 저장하는 중입니다.');
        voyage = await call('/stops/' + position, { method:'PUT', body:{ ...job, ...(measurement ? { location:measurement } : {}) } });
        if (!active()) return;
        if (visits[position]?.write === job.write) {
          delete visits[position];
          if (job.status !== 'pending' && Number(position) === selected) selected = next()?.position ?? selected;
        } else visits[position].revision = pickStop(Number(position)).revision;
        persist();
      }
      saveNotice('방문 기록이 서버에 저장됐습니다.');
    } catch (error) {
      if (!active()) return;
      conflicts = error.status === 409;
      saveNotice(conflicts ? '다른 화면에서 기록이 바뀌었어요. 보관할 기록을 선택해주세요.'
        : '서버 저장에 실패했습니다. 기기에 남은 기록을 다시 저장할 수 있어요.');
    } finally { flushing = false; if (active()) render(); }
  }
  async function reconcile(overwrite) {
    voyage = await call('');
    if (!active()) return;
    if (overwrite && (voyage.status === 'in_progress' || recordPhotos())) {
      for (const [position, pending] of Object.entries(visits)) {
        const stop = pickStop(Number(position));
        pending.revision = stop.revision;
        if (photoPolicy) pending.status = stop.status;
        pending.write = crypto.randomUUID();
      }
    } else visits = {};
    conflicts = false;
    persist();
    render();
    if (overwrite) void flushVisits();
  }
  async function stateChange(status) {
    if (flushing || netStatus()) {
      await flushVisits();
      if (flushing || netStatus()) return saveNotice('방문 기록을 먼저 동기화해주세요.');
    }
    if (status === 'abandoned' && !window.confirm('이 코스를 끝낼까요? 남긴 기록은 내 활동에서 다시 볼 수 있어요.')) return;
    voyage = await call('/status', { method:'PUT', body:{ status, revision:voyage.revision, write:crypto.randomUUID() } });
    mode = 'voyage';
    saveNotice('');
    if (status==='completed') void loadRewards();
  }
  async function upload(jobs) {
    const position = jobs[0].position;
    if (netStatus()) {
      await flushVisits();
      if (netStatus()) return saveNotice('방문 메모를 먼저 동기화해주세요.');
    }
    if (!active() || loadingPhoto) return;
    loadingPhoto = true;
    failedUploads.delete(position);
    actionError = '';
    render();
    const total = jobs.length;
    const wasCompleted = voyage.status === 'completed';
    let previewURL;
    try {
      while (active() && jobs.length) {
        const job = jobs[0];
        const progress = text => {
          const target = root.querySelector('#voyage-upload-status');
          if (target) target.textContent = `${total-jobs.length+1}/${total} · ${text}`;
        };
        progress('사진을 변환하는 중입니다.');
        job.blob ??= await compress(job.source);
        if (!active()) return;
        previewURL = URL.createObjectURL(job.blob);
        const preview = root.querySelector('#voyage-photo-preview');
        if (preview && selected === position) {
          const image = document.createElement('img');
          image.src = previewURL;
          image.alt = '업로드할 사진 미리보기';
          preview.replaceChildren(image);
        }
        const previouslyVisited = pickStop(position)?.status === 'visited';
        const previouslyCompleted = voyage.status === 'completed';
        voyage = await uploadWebp('/api/daylog/voyages/' + id + '/stops/' + position + '/photos/' + job.id,
          job.blob, window.daylogAuth.token(), value => progress('사진 업로드 ' + value + '%'));
        if (!active()) return;
        jobs.shift();
        if (voyage.courseSlug && photoPolicy) {
          const props = { courseId:voyage.courseSlug, flow:'voyage' };
          if (!previouslyVisited && pickStop(position)?.status === 'visited') track('stop_check', { ...props, stopOrder:position });
          if (!previouslyCompleted && voyage.status === 'completed') track('trip_complete', { ...props, visited:voyage.visited, total:voyage.total });
        }
        if (voyage.stops.find(stop => stop.position === position)?.photos.includes(job.id)) {
          urls.set(job.id, previewURL);
        } else URL.revokeObjectURL(previewURL);
        previewURL = undefined;
        if (photoPolicy) photoDestination = position;
      }
      if (active() && wasCompleted === (voyage.status === 'completed')) toast('사진이 저장됐습니다.');
    } catch (error) {
      if (!active()) return;
      if (!jobs[0].blob) jobs.shift();
      if (jobs.length) failedUploads.set(position,jobs);
      actionError = error.message;
    } finally {
      if (previewURL) URL.revokeObjectURL(previewURL);
      loadingPhoto = false;
      if (active()) {
        if (!wasCompleted && voyage.status === 'completed') {
          mode = failedUploads.size ? 'photos' : 'voyage';
          if (failedUploads.has(position)) selected = position;
          toast('모든 장소를 기록했어요. 항해일지를 만들었습니다.');
          void loadRewards();
        }
        render();
        if (netStatus()) void flushVisits();
      }
    }
  }
  function captureJournalFields() {
    const form = root.querySelector('#journal-form');
    if (!form) return;
    if (!form.reportValidity()) throw new Error('항해일지 제목을 입력해주세요.');
    const fields = new FormData(form);
    journalDraft = { title: fields.get('title'), introduction: fields.get('introduction'), cover:fields.get('cover') || null };
  }
  async function saveJournal(published, useServerFields = false) {
    if (!useServerFields) captureJournalFields();
    const wasPublished = voyage.journal.published;
    voyage = await call('/journal', { method:'PUT', body:{ ...(useServerFields ? voyage.journal : journalDraft || voyage.journal),
      published, revision:voyage.journal.revision, write:crypto.randomUUID() } });
    if (!active()) return;
    if (!wasPublished && voyage.journal.published && voyage.courseSlug) track('journal_publish', { courseId:voyage.courseSlug, flow:'voyage' });
    journalDraft = undefined;
    mode = 'journal';
    toast(published ? '공개 항해일지가 저장됐습니다.' : '비공개 항해일지가 저장됐습니다.');
  }

  const opts = { signal:lifetime.signal };
  root.addEventListener('input', event => {
    if (event.target.id === 'visit-note' && !loadingPhoto && (voyage.status === 'in_progress' || recordPhotos())) {
      queueVisit(visits[selected]?.status || pickStop().status, event.target.value);
    }
  }, opts);
  root.addEventListener('change', event => {
    if (!['voyage-file','voyage-camera'].includes(event.target.id) || loadingPhoto || actionBusy || failedUploads.has(selected)) return;
    if (flushing) { toast('방문 기록을 저장한 뒤 사진을 선택해주세요.'); event.target.value = ''; return; }
    const files = [...event.target.files];
    event.target.value = '';
    const stop = pickStop();
    if (stop.photos.length + stop.pendingPhotos.length + files.length > limits.voyageStopImages) {
      toast('장소당 최대 ' + limits.voyageStopImages + '장까지 선택할 수 있어요.');
      return;
    }
    if (files.length) void upload(files.map(source => ({ source, position:selected, id:crypto.randomUUID() })));
  }, opts);
  root.addEventListener('submit', async event => {
    if (event.target.id !== 'journal-form') return;
    event.preventDefault();
    if (actionBusy) return;
    actionBusy = true;
    try { await saveJournal(voyage.journal.published); actionError = ''; }
    catch (error) { actionError = error.message; }
    finally { actionBusy = false; if (active()) render(); }
  }, opts);
  root.addEventListener('click', async event => {
    const control = event.target.closest('button');
    if (!control || !active()) return;
    const d = control.dataset;
    if ('sailReplay' in d && voyage.journal) {
      void playJournalStory(control,journalData(),regionName(),false,{
        route, tiles:options.tiles, onAction:() => { mode = 'journal'; render(); root.querySelector('#journal-form input')?.focus(); },
      });
      return;
    }
    if ('replay' in d) { replayVoyageMap(control); return; }
    if (d.map) { chartMode = d.map; render(); return; }
    if (d.stop) { selected = Number(d.stop); render(); root.querySelector('.voyage-current h2')?.scrollIntoView({ block:'nearest' }); return; }
    if (d.visit) {
      if (actionBusy) return;
      queueVisit(d.visit, root.querySelector('#visit-note').value);
      void flushVisits();
      return;
    }
    if ('visitRetry' in d) { void flushVisits(); return; }
    const failed = failedUploads.get(selected);
    if ('photoRetry' in d && failed && !loadingPhoto && !actionBusy) { void upload(failed); return; }
    if (!('gps' in d) && !d.conflict && !d.voyageState && !d.photoDelete && !d.photoMove && !d.view
      && !('journalPublish' in d) && !('journalPrivate' in d)) return;
    if (actionBusy || loadingPhoto) return;
    actionBusy = true;
    control.disabled = true;
    actionError = '';
    try {
      if ('gps' in d && gpsEnabled) {
        const position = selected, note = root.querySelector('#visit-note').value;
        saveNotice('이 방문의 위치를 확인하는 중입니다.');
        const measured = await geo();
        if (!active()) return;
        queueVisit('visited', note, true, measured, position);
        void flushVisits();
        return;
      }
      if (d.conflict) await reconcile(d.conflict === 'local');
      if (d.voyageState) await stateChange(d.voyageState);
      if (d.photoDelete) {
        if (netStatus()) {
          await flushVisits();
          if (netStatus()) return;
        }
        voyage = await call('/photos/' + d.photoDelete, { method:'DELETE' });
        if (photoDestination === selected && !pickStop().photos.length) photoDestination = undefined;
        if (failed?.[0]?.id === d.photoDelete) {
          failed.shift();
          if (!failed.length) failedUploads.delete(selected);
        }
        if (urls.has(d.photoDelete)) { URL.revokeObjectURL(urls.get(d.photoDelete)); urls.delete(d.photoDelete); }
      }
      if (d.photoMove) {
        const [index, delta] = d.photoMove.split(':').map(Number);
        const photos = [...pickStop().photos], [item] = photos.splice(index,1);
        photos.splice(index+delta,0,item);
        voyage = await call('/stops/' + selected + '/order', { method:'PUT', body:{ photos } });
      }
      if (d.view) {
        if (d.view==='preview') captureJournalFields();
        mode = d.view;
      }
      if ('journalPublish' in d) await saveJournal(true);
      if ('journalPrivate' in d) await saveJournal(false, true);
    } catch (error) {
      actionError = error.message;
      if (d.photoDelete || d.photoMove) voyage = await call('').catch(() => voyage);
    } finally { actionBusy = false; if (active()) render(); }
  }, opts);
  window.addEventListener('online', () => void flushVisits(), opts);
  if (netStatus()) { saveNotice('이 기기의 방문 기록을 복구했습니다.'); void flushVisits(); }
  render();
  if(voyage.status==='completed') void loadRewards();
  const points = voyage.stops.map(({ latitude, longitude }) => ({ latitude, longitude }));
  if (points.every(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))) {
    request('/route', { method:'POST', body:{ stops:points }, signal:lifetime.signal })
      .then(result => { if (active()) { route = result.route; if (chartMode === 'geo') render(); } }).catch(() => {});
  }
  return cleanup;
}
