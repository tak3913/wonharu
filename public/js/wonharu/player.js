import { downloadCalendar } from './calendar-export.js';
import { mountDayImage } from './day-image.js';
import { mapLink, renderMap } from '../daylog/map.js';
import { attachmentsFor, dateLabel, durationLabel, durationOf, hasLocation, stopColor, themeFor, time, transitLabel } from './model.js';
import { dial, doodle, escape, icon } from './art.js';
import { dialVideoFrames } from './thumbnail.js';

const photoSceneDuration = 3800;
const isVideo = media => media?.type.startsWith('video/');
const playLabel = running => `${icon(running ? 'pause' : 'play', 21)} ${running ? '일시정지' : '하루 재생'}`;

function mediaMarkup(stop, media) {
  // 사진이 없으면 그림일기의 그림 칸처럼 스티커와 장소 이름을 크게 그린다.
  if (!media) return `<div class="media-empty">${doodle(stop.doodle, 74) || icon('image', 34)}<strong>${escape(stop.place || stop.title || '')}</strong>${stop.review ? '' : '<span>아직 붙인 사진이 없어요.</span>'}</div>`;
  const src = escape(media.url);
  if (isVideo(media)) return `<video src="${src}" playsinline controls preload="metadata" aria-label="${escape(stop.title)} 영상"></video>`;
  return `<img src="${src}" alt="${escape(media.label || ((stop.place || stop.title) + ' 사진'))}">`;
}

const heading = day => day.id === 'seongsu-saturday'
  ? '<em>성수</em>에서 보낸 토요일<span aria-hidden="true">♡</span>'
  : escape(day.title);
const range = day => `${time(day.stops[0].start)}–${time(day.stops.at(-1).end)}`;
function clockParts(minute) {
  const hour = Math.floor(minute / 60) % 24;
  return {
    period: (minute >= 1440 ? '다음 날 ' : '') + (hour < 12 ? '오전' : '오후'),
    clock: (hour % 12 || 12) + ':' + String(minute % 60).padStart(2, '0'),
  };
}
function diaryTime(start, end) {
  const a = clockParts(start), b = clockParts(end);
  return `${a.period} ${a.clock}–${a.period === b.period ? '' : b.period + ' '}${b.clock}`;
}

function diaryLines(stop, previous) {
  const label = transitLabel(stop.transit);
  const note = stop.transit?.note;
  const from = previous ? previous.place || previous.title : '출발';
  const to = stop.place || stop.title;
  const move = previous || label || note ? `<section class="diary-entry">
    <h3>${previous ? '이전 장소에서 여기까지' : '첫 장소까지'}</h3>
    <div class="diary-writing">
    <p>${escape(from)} → ${escape(to)}${label ? ` · ${escape(label)}` : ''}</p>
    ${note ? `<p>${escape(note)}</p>` : !label ? '<p class="diary-empty">남긴 이동 정보가 없어요.</p>' : ''}
    </div></section>` : '';
  return `<section class="diary-entry"><h3>한 줄 남기기</h3><div class="diary-writing">
    ${stop.review ? `<p>${escape(stop.review)}</p>` : '<p class="diary-empty">남긴 한 줄이 없어요.</p>'}
    </div></section>${move}`;
}

export function mountPlayer(host, day, actions, { detailed = false } = {}) {
  const { stops } = day;
  const titleTag = detailed ? 'h1' : 'h3';
  const places = new Set(stops.map(stop => stop.place?.trim()).filter(Boolean));
  const outline = [day.location, durationLabel(durationOf(stops)), places.size ? places.size + '곳' : stops.length + '개 일정']
    .filter(Boolean).join(' · ');
  const canReact = day.visibility !== 'private';
  const theme = themeFor(day.category);
  const thumbnails = dialVideoFrames(() => { if (dialWrap.isConnected) renderDial(); });
  let index = Math.max(0, stops.findIndex(stop => stop.id === day.initial));
  let running = false, timer, video, sequenceStarted = false, mediaIndex = 0, showCover = false;
  let returnControl, returnStop, returnMarker;
  const originLink = day.source ? `<a class="original-link" href="/day/${encodeURIComponent(day.source)}">원본 하루 보기</a>` : '';
  const located = detailed ? stops.filter(hasLocation) : [];
  const detailUrl = '/day/' + encodeURIComponent(day.id);
  const followUrl = '/draw?follow=' + encodeURIComponent(day.id);
  const primaryFollow = canReact
    ? `<a class="crayon follow-link primary-follow" href="${followUrl}">${icon('follow', 20)} 내 원하루에 추가</a>` : '';
  const likeButton = canReact ? `<button type="button" class="plain icon-button" data-reaction="like" aria-label="좋아요" aria-pressed="false">${icon('heart', 29)}</button>` : '';
  const coverPhoto = day.cover ? `<button type="button" class="day-cover" data-action="cover" aria-label="대표 사진 크게 보기">
    <img src="${escape(day.cover.url)}" alt="${escape(day.title)} 대표 사진"></button>` : '';
  // 일정 사이의 이동은 목록에서도 한 줄로 보여준다(첫 장소는 '출발').
  const transitLine = (stop, i) => {
    const label = transitLabel(stop.transit);
    const note = stop.transit?.note;
    if (!label && !note) return '';
    return `<p class="schedule-transit"><span aria-hidden="true">${i ? '↓' : '→'}</span>${i ? '' : '<b>출발</b> '}${escape([label, note].filter(Boolean).join(' · '))}</p>`;
  };
  const placeDetails = stop => [stop.hours, stop.price, stop.booking].filter(Boolean).map(escape).join(' · ');
  const row = (stop, i) => {
    const items = attachmentsFor(stop);
    const mediaIcon = items.some(isVideo) ? 'video' : items.length ? 'image' : 'right';
    return `${transitLine(stop, i)}<button type="button" class="schedule-row" data-stop="${escape(stop.id)}"><time>${time(stop.start)}</time>
      <span class="schedule-dot" style="--stop-ink:${stopColor(theme, stop, i)}" aria-hidden="true"></span>
      <span class="schedule-text"><strong>${escape(stop.title)}</strong>${stop.place ? `<small>${escape(stop.place)}</small>` : ''}${detailed && placeDetails(stop) ? `<small class="stop-facts">${placeDetails(stop)}</small>` : ''}</span>
      ${icon(mediaIcon, 19)}</button>`;
  };
  host.innerHTML = `<article class="feature circle-feature">
  <header class="circle-intro"><${titleTag} class="sheet-title${day.id === 'seongsu-saturday' ? ' seongsu-title' : ''}">${detailed ? heading(day) : `<a href="${detailUrl}">${heading(day)}</a>`}</${titleTag}>
  <p class="sheet-sub">${detailed ? `${day.date ? dateLabel(day.date) + ' · ' : ''}${day.location ? escape(day.location) + ' · ' : ''}${range(day)}` : escape(outline)}
  <span class="sample-tag">${escape(theme.label)}</span>${day.official ? ' <span class="sample-tag official">원하루가 고른 서울 코스</span>' : day.sample ? ' <span class="sample-tag">체험용 예시</span>' : day.visibility === 'public' ? ' <span class="sample-tag">사람들이 공유한 하루</span>' : ''}</p>
  ${detailed && day.introduction ? `<p class="day-introduction">${escape(day.introduction)}</p>` : ''}
  ${!detailed ? `<p class="home-visit-order">${escape(stops.map(stop => stop.title).join(' → '))}</p>` : ''}
  ${detailed && day.guide ? `<dl class="course-guide">
    <dt>예상 비용</dt><dd>${escape(day.guide.cost)}</dd>
    <dt>예약 필요한 장소</dt><dd>${escape(day.guide.booking)}</dd>
    <dt>공간</dt><dd>${escape(day.guide.setting)}</dd>${day.availableFrom ? `<dt>전시 기간</dt><dd>${escape(day.availableFrom)} – ${escape(day.until)}</dd>` : ''}</dl>` : ''}
  ${detailed ? primaryFollow : ''}
  ${located.length ? `<a class="pill full-route-link" href="#day-route">${icon('pin', 18)} 전체 동선 보기</a>` : ''}
  ${detailed && day.viewerOwns ? '<button type="button" class="pill day-image-action" data-action="save-image">원형표 이미지 저장</button>' : ''}
  ${detailed && day.viewerOwns && day.date ? '<button type="button" class="pill" data-action="save-calendar">캘린더 파일 저장 (.ics)</button>' : ''}
  ${detailed ? coverPhoto : ''}</header>
  <div class="dial-column">
  <div class="dial-wrap"></div>
  ${!detailed ? '<p class="home-dial-hint">시간 칸을 누르면 장소와 사진을 볼 수 있어요</p>' : ''}
  <div class="dial-actions">${detailed ? likeButton : ''}
  <button type="button" class="crayon" data-action="play"></button>${detailed ? '' : primaryFollow}</div></div>
  <section class="circle-itinerary" aria-label="하루의 일정">
  ${!detailed && day.introduction ? `<p class="day-introduction">${escape(day.introduction)}</p>` : ''}
  ${!detailed ? coverPhoto : ''}
  <div class="schedule-list">${stops.map(row).join('')}</div>
  ${canReact ? `<div class="secondary-actions">${detailed ? '' : likeButton}
  <button type="button" class="pill" data-reaction="bookmark" aria-describedby="bookmark-storage" aria-pressed="false">${icon('save', 19)}<span>보관함에 저장</span></button>
  <button type="button" class="plain icon-button" data-action="share" aria-label="공유하기">${icon('share')}</button></div><p class="bookmark-storage" id="bookmark-storage"></p>` : ''}${originLink}
  </section>
  ${located.length ? `<section class="day-route" id="day-route" aria-labelledby="day-route-title" tabindex="-1">
    <h2 id="day-route-title">전체 동선 보기</h2><p>점선은 방문 순서를 표시해요. 이동 경로와 장소별 운영·대기 안내는 아래 링크에서 확인할 수 있어요.</p><div data-route-map></div>
    <ol>${stops.map((stop, i) => `<li><button type="button" class="plain" data-stop="${escape(stop.id)}">
      <span>${i + 1}</span><time>${time(stop.start)}</time>${escape(stop.place || stop.title)}</button>
      ${stop.infoUrl || stop.link || hasLocation(stop) ? `<a href="${escape(stop.infoUrl || stop.link || mapLink(stop.latitude, stop.longitude, stop.place || stop.title))}" target="_blank" rel="noopener noreferrer">${stop.infoUrl ? '공식 안내' : '장소 안내'} ↗</a>` : ''}</li>`).join('')}</ol>
  </section>` : ''}</article>
  <dialog class="story diary" aria-label="${escape(day.title)} 그림일기">
    <div class="story-shell"><div class="story-head"><p class="diary-date">${day.date ? escape(dateLabel(day.date)) + ' · ' : ''}<strong>${escape(day.title)}</strong></p>
    <button type="button" class="plain icon-button" data-action="close" aria-label="스토리 닫기">${icon('close')}</button></div>
    <div class="story-meter" aria-hidden="true">${stops.map(() => '<span></span>').join('')}</div>
    <div class="caption" data-caption aria-live="polite"></div>
    <div class="diary-picture">
      <div class="scene" data-scene></div><p class="media-credit" data-media-credit hidden></p>
      <div class="media-pager" data-pager></div>
    </div>
    <div class="diary-lines" data-diary></div>
    <div class="stop-list" aria-label="스토리 일정 선택">${stops.map((stop, i) => `<button type="button" class="pill" data-stop="${escape(stop.id)}"
      style="--pill:${stopColor(theme, stop, i)}" aria-pressed="false"><i aria-hidden="true"></i><span>${escape(stop.title)}</span></button>`).join('')}</div>
    <div class="story-controls"><button type="button" class="plain" data-action="prev">${icon('left', 19)} 이전 일정</button>
    <button type="button" class="crayon" data-action="play"></button>
    <button type="button" class="plain" data-action="next">다음 일정 ${icon('right', 19)}</button></div></div>
  </dialog>`;
  const dialog = host.querySelector('.story');
  const dialWrap = host.querySelector('.dial-wrap');
  const routeMap = host.querySelector('[data-route-map]');
  const markers = located.map(stop => ({ name: stop.place || stop.title, latitude: stop.latitude, longitude: stop.longitude }));
  const dayImage = day.viewerOwns ? mountDayImage(host, day) : null;
  const scene = dialog.querySelector('[data-scene]');
  const pager = dialog.querySelector('[data-pager]');
  const notebook = dialog.querySelector('[data-diary]');
  const credit = dialog.querySelector('[data-media-credit]');
  const buttons = host.querySelectorAll('[data-action="play"]');

  function syncReactions() {
    const storage = host.querySelector('#bookmark-storage');
    if (storage) storage.textContent = actions.access?.() ? '내 계정의 보관함에 저장돼요.' : '이 브라우저에 저장돼요.';
    for (const button of host.querySelectorAll('[data-reaction]')) {
      const active = actions.hasReaction(day.id, button.dataset.reaction);
      button.setAttribute('aria-pressed', active);
      if (button.dataset.reaction === 'bookmark') button.querySelector('span').textContent = active ? '보관함에 저장됨' : '보관함에 저장';
    }
  }

  function renderDial() {
    const focused = dialWrap.contains(document.activeElement) ? document.activeElement.dataset.stop : null;
    dialWrap.innerHTML = dial(stops, { selected: showCover ? null : stops[index].id, interactive: true, category: day.category, showMedia: true, videoFrames: thumbnails.frames, range: day.range });
    if (focused) findWedge(focused)?.focus({ preventScroll: true });
    if (routeMap) {
      const marker = routeMap.contains(document.activeElement) ? document.activeElement.dataset.mapStop : undefined;
      routeMap.innerHTML = renderMap({ stops: markers, selected: showCover ? -1 : located.findIndex(stop => stop.id === stops[index].id), interactive: true });
      if (marker !== undefined) routeMap.querySelector(`[data-map-stop="${Number(marker)}"]`)?.focus({ preventScroll: true });
    }
    for (const button of host.querySelectorAll('button[data-stop]')) button.setAttribute('aria-pressed', !showCover && button.dataset.stop === stops[index].id);
  }
  const findWedge = id => [...dialWrap.querySelectorAll('[data-stop]')].find(node => node.dataset.stop === id);

  function advance() {
    if (!running) return;
    if (mediaIndex + 1 < attachmentsFor(stops[index]).length) {
      mediaIndex++;
      renderScene();
    } else if (index + 1 < stops.length) select(index + 1);
    else {
      running = false;
      sequenceStarted = false;
      schedule();
    }
  }

  function schedule() {
    clearTimeout(timer);
    for (const button of buttons) button.innerHTML = playLabel(running);
    if (!running) { video?.pause(); return; }
    if (!video) { timer = setTimeout(advance, photoSceneDuration); return; }
    const current = video;
    if (current.ended) current.currentTime = 0;
    current.play().catch(error => {
      if (!running || current !== video) return;
      if (error.name === 'NotAllowedError') {
        running = false;
        schedule();
      } else timer = setTimeout(advance, photoSceneDuration);
    });
  }

  function renderScene(autoplay = false) {
    const stop = stops[index];
    const items = showCover ? [] : attachmentsFor(stop);
    const active = showCover ? day.cover : items[mediaIndex];
    renderDial();
    dialog.querySelectorAll('.story-meter span').forEach((bar, i) => bar.classList.toggle('on', !showCover && i <= index));
    dialog.querySelector('[data-action="prev"]').disabled = showCover || index === 0;
    dialog.querySelector('[data-action="next"]').disabled = !showCover && index === stops.length - 1;
    video?.pause();
    scene.innerHTML = mediaMarkup(showCover ? { title: day.title } : stop, active);
    scene.classList.toggle('empty', !active);
    dialog.querySelector('[data-caption]').innerHTML = showCover ? '<h2>대표 사진</h2>'
      : `<h2>${diaryTime(stop.start, stop.end)} · ${escape(stop.title)}</h2>
      ${hasLocation(stop) ? `<a class="caption-place" target="_blank" rel="noopener noreferrer" href="${escape(mapLink(stop.latitude, stop.longitude, stop.place || stop.title))}">${icon('pin', 15)}${escape(stop.place || '지도에서 위치 보기')}</a>`
        : stop.link ? `<a class="caption-place" target="_blank" rel="noopener noreferrer" href="${escape(stop.link)}">${icon('pin', 15)}${escape(stop.place || '지도에서 보기')} ↗</a>`
        : stop.place ? `<span class="caption-place">${icon('pin', 15)}${escape(stop.place)}</span>` : ''}${doodle(stop.doodle, 30)}
      ${placeDetails(stop) ? `<small class="stop-facts">${placeDetails(stop)}${stop.infoUrl ? ` · <a href="${escape(stop.infoUrl)}" target="_blank" rel="noopener noreferrer">공식 안내 ↗</a>` : ''}</small>` : ''}
      ${stop.event ? `<a class="caption-place" href="${escape(stop.event.url || '/seoul-events/' + encodeURIComponent(stop.event.source) + '/' + encodeURIComponent(stop.event.id) + '?date=' + encodeURIComponent(day.date || ''))}" target="_blank" rel="noopener noreferrer">원본 행사 보기 ↗</a>` : ''}
      `;
    credit.hidden = !active?.label;
    credit.textContent = active?.label || '';
    notebook.hidden = showCover;
    notebook.innerHTML = showCover ? '' : diaryLines(stop, stops[index - 1]);
    const pagerFocus = pager.contains(document.activeElement) ? document.activeElement.dataset.action : null;
    pager.innerHTML = items.length > 1 ? `<button type="button" class="pill" data-action="prev-media"${mediaIndex === 0 ? ' disabled' : ''} aria-label="이전 사진 또는 영상">${icon('left', 16)}</button>
      <span aria-live="polite">${mediaIndex + 1} / ${items.length}</span>
      <button type="button" class="pill" data-action="next-media"${mediaIndex === items.length - 1 ? ' disabled' : ''} aria-label="다음 사진 또는 영상">${icon('right', 16)}</button>` : '';
    if (pagerFocus) {
      const options = [...pager.querySelectorAll('button:not(:disabled)')];
      (options.find(button => button.dataset.action === pagerFocus) || options[0])?.focus({ preventScroll: true });
    }
    video = scene.querySelector('video');
    const current = video;
    video?.addEventListener('ended', () => { if (current === video) advance(); });
    scene.firstElementChild?.addEventListener('error', event => {
      if (!event.target.isConnected) return;
      scene.innerHTML = '<div class="media-empty">이 장면을 불러오지 못했어요.</div>';
      video = null;
      schedule();
    }, { once: true });
    schedule();
    if (autoplay && !running) video?.play().catch(() => {});
  }

  function openStory(control) {
    if (dialog.open) return;
    returnControl = control;
    returnStop = dialWrap.contains(control) ? control.dataset.stop : null;
    returnMarker = control?.dataset.mapStop;
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function select(next, control) {
    if (next < 0 || next >= stops.length) return;
    if (control && index !== next && dialog.open) dialog.scrollTop = 0;
    index = next;
    mediaIndex = 0;
    showCover = false;
    if (control) openStory(control);
    renderScene(Boolean(control));
  }

  function closeStory(event) {
    event?.preventDefault();
    running = false;
    sequenceStarted = false;
    schedule();
    scene.replaceChildren();
    video = null;
    dialog.close();
    const focus = returnStop ? findWedge(returnStop) : returnMarker !== undefined
      ? routeMap?.querySelector(`[data-map-stop="${Number(returnMarker)}"]`) : returnControl;
    focus?.focus({ preventScroll: true });
  }

  function togglePlayback(control) {
    openStory(control);
    running = !running;
    if (running && !sequenceStarted) {
      sequenceStarted = true;
      select(0);
    } else schedule();
  }

  async function onClick(event) {
    const control = event.target.closest('[data-stop],[data-action],[data-reaction],[data-map-stop]');
    if (!control || !host.contains(control)) return;
    const { stop, action, reaction, mapStop } = control.dataset;
    const stopId = stop || located[Number(mapStop)]?.id;
    if (stopId) return select(stops.findIndex(item => item.id === stopId), control);
    if (reaction) {
      control.disabled = true;
      try { await actions.react(day.id, reaction); }
      finally { control.disabled = false; syncReactions(); }
      return;
    }
    switch (action) {
      case 'prev': select(index - 1, control); break;
      case 'next': select(showCover ? 0 : index + 1, control); break;
      case 'prev-media':
      case 'next-media':
        mediaIndex += action === 'prev-media' ? -1 : 1;
        renderScene(true);
        break;
      case 'cover':
        openStory(control);
        showCover = true;
        running = false;
        sequenceStarted = false;
        renderScene();
        break;
      case 'close': closeStory(); break;
      case 'share': actions.share(day); break;
      case 'save-image': dayImage?.open(); break;
      case 'save-calendar': downloadCalendar(day); break;
      case 'play':
        togglePlayback(control);
        break;
    }
  }

  function onKey(event) {
    if (!event.target.matches('.wedge[data-stop],[data-map-stop]') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    const stopId = event.target.dataset.stop || located[Number(event.target.dataset.mapStop)]?.id;
    select(stops.findIndex(stop => stop.id === stopId), event.target);
  }

  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);
  dialog.addEventListener('cancel', closeStory);
  syncReactions();
  thumbnails.sync(stops);
  renderDial();
  schedule();
  return {
    syncReactions,
    play: () => togglePlayback(buttons[0]),
    destroy() {
      thumbnails.destroy();
      dayImage?.destroy();
      running = false;
      clearTimeout(timer);
      video?.pause();
      dialog.removeEventListener('cancel', closeStory);
      if (dialog.open) dialog.close();
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
    },
  };
}
