import { attachmentsFor, dateLabel, stopColor, themeFor, time } from './model.js';
import { dial, doodle, escape, icon } from './art.js';

const mobile = matchMedia('(max-width: 670px)');
const duration = 3800;
const isVideo = stop => stop.media?.type.startsWith('video/');
const pills = (stops, theme) => stops.map((stop, i) => `<button type="button" class="pill" data-stop="${escape(stop.id)}"
  style="--pill:${stopColor(theme, stop, i)}" aria-pressed="false"><i aria-hidden="true"></i><span>${escape(stop.title)}</span></button>`).join('');
const playLabel = running => `${icon(running ? 'pause' : 'play', 21)} ${running ? '일시정지' : '하루 재생'}`;
const clockLabel = minute => `${minute < 720 ? '오전' : '오후'} ${Math.floor(minute / 60) % 12 || 12}시${minute % 60 ? ' ' + minute % 60 + '분' : ''}`;

function mediaMarkup(stop, peek) {
  if (!stop.media) return `<div class="media-empty">${icon('image', 34)}<span>이 일정에는 사진이나 영상이 없어요.</span></div>`;
  const src = escape(stop.media.url);
  if (isVideo(stop)) return `<video src="${src}" playsinline controls preload="metadata" aria-label="${escape(stop.title)} 영상"></video>`;
  return `<img src="${src}" alt="${escape(stop.place || stop.title)} 사진"${stop.doodle === 'coffee' ? ' class="coffee-photo"' : ''}>${peek ? `<button type="button" class="peek-play" data-action="peek" aria-label="이 장면 크게 보기">${icon('play', 30)}</button>` : ''}`;
}
const caption = stop => `<h2>${clockLabel(stop.start)} · ${escape(stop.title)}</h2>${doodle(stop.doodle, 34)}
  ${stop.place ? `<span class="caption-place">${icon('pin', 15)}${escape(stop.place)}</span>` : ''}`;

const heading = day => day.id === 'seongsu-saturday'
  ? '<em>성수</em>에서 보낸 토요일<span aria-hidden="true">♡</span>'
  : escape(day.title);
const range = day => `${time(day.stops[0].start)}–${time(day.stops.at(-1).end)}`;

export function mountPlayer(host, day, actions) {
  const { stops } = day;
  const canReact = day.visibility !== 'private';
  const theme = themeFor(day.category);
  let showCover = Boolean(day.cover);
  const coverScene = day.cover && { title: day.title, media: day.cover };
  const coverButton = day.cover ? `<button type="button" class="pill" data-action="cover" aria-pressed="false">${icon('image', 15)} 대표 사진</button>` : '';
  const stopControls = coverButton + pills(stops, theme);
  const originLink = day.source ? `<a class="original-link" href="/day/${encodeURIComponent(day.source)}">원본 하루 보기</a>` : '';
  let index = Math.max(0, stops.findIndex(stop => stop.id === day.initial));
  let running = false, timer, video, hasPlayed = false, mediaIndex = 0;
  const reactionButton = kind => kind === 'like'
    ? `<button type="button" class="plain icon-button" data-reaction="like" aria-label="좋아요" aria-pressed="false">${icon('heart', 29)}</button>`
    : `<button type="button" class="crayon pink" data-reaction="bookmark" aria-pressed="false">${icon('save', 19)}<span>이 하루 저장</span></button>`;
  host.innerHTML = `<article class="feature">
  <div class="dial-column"><h1 class="sheet-title${day.id === 'seongsu-saturday' ? ' seongsu-title' : ''}">${heading(day)}</h1>
  <p class="sheet-sub">${day.date ? dateLabel(day.date) + ' · ' : ''}${day.location ? escape(day.location) + ' · ' : ''}${range(day)} <span class="sample-tag">${escape(theme.label)}</span>${day.sample ? ' <span class="sample-tag">샘플</span>' : ''}</p>
  <div class="dial-wrap"></div>
  <div class="dial-actions">${canReact ? reactionButton('like') : ''}<button type="button" class="crayon" data-action="play"></button></div>
  </div><div class="media-panel">
  <div class="photo-frame"><div class="scene" data-scene></div></div>
  <div class="caption" data-caption aria-live="polite"></div><div class="media-pager" data-pager></div>
  <div class="media-actions"><div class="stop-list" aria-label="일정 선택">${stopControls}</div>
  ${canReact ? `<div class="secondary-actions"><a class="crayon follow-link" href="/draw?follow=${encodeURIComponent(day.id)}">${icon('follow', 19)} 이 하루 따라 하기</a>${reactionButton('bookmark')}<button type="button" class="plain icon-button" data-action="share" aria-label="공유하기">${icon('share')}</button></div>` : ''}</div>${originLink}
  </div></article>
  <dialog class="story" aria-label="${escape(day.title)} 하루 재생">
    <div class="story-shell"><div class="story-head"><strong>${escape(day.title)}</strong>
    <button type="button" class="plain icon-button" data-action="close" aria-label="스토리 닫기">${icon('close')}</button></div>
    <div class="story-meter" aria-hidden="true">${stops.map(() => '<span></span>').join('')}</div>
    <div class="scene" data-scene></div><div class="caption" data-caption aria-live="polite"></div><div class="media-pager" data-pager></div>
    <div class="stop-list" aria-label="스토리 일정 선택">${stopControls}</div>
    <div class="story-controls"><button type="button" class="plain" data-action="prev">${icon('left', 19)} 이전</button>
    <button type="button" class="crayon" data-action="play"></button>
    <button type="button" class="plain" data-action="next">다음 ${icon('right', 19)}</button></div></div>
  </dialog>`;
  const dialog = host.querySelector('.story');
  const desk = host.querySelector('.media-panel');
  const dialWrap = host.querySelector('.dial-wrap');
  const buttons = host.querySelectorAll('[data-action="play"]');
  let returnFocus;

  function syncReactions() {
    for (const button of host.querySelectorAll('[data-reaction]')) {
      const active = actions.hasReaction(day.id, button.dataset.reaction);
      button.setAttribute('aria-pressed', active);
      if (button.dataset.reaction === 'bookmark') button.querySelector('span').textContent = active ? '보관함에 저장됨' : '이 하루 저장';
    }
  }

  function advance() {
    if (!running) return;
    if (mediaIndex + 1 < attachmentsFor(stops[index]).length) {
      mediaIndex++;
      render();
    } else if (index + 1 < stops.length) select(index + 1);
    else {
      running = false;
      hasPlayed = false;
      schedule();
    }
  }

  function schedule() {
    clearTimeout(timer);
    for (const button of buttons) button.innerHTML = playLabel(running);
    if (!running) {
      if (video && !video.paused) video.pause();
      return;
    }
    if (video) {
      const current = video;
      if (current.ended) current.currentTime = 0;
      current.play().catch(() => {
        if (running && current === video) timer = setTimeout(advance, duration);
      });
    } else {
      timer = setTimeout(advance, duration);
    }
  }

  function render() {
    const stop = stops[index];
    const dialFocus = dialWrap.contains(document.activeElement) ? document.activeElement.dataset.stop : null;
    dialWrap.innerHTML = dial(stops, { selected: showCover ? null : stop.id, interactive: true, category: day.category, showMedia: !day.sample });
    if (dialFocus) [...dialWrap.querySelectorAll('[data-stop]')].find(node => node.dataset.stop === dialFocus)?.focus();
    for (const button of host.querySelectorAll('button[data-stop]')) button.setAttribute('aria-pressed', !showCover && button.dataset.stop === stop.id);
    for (const button of host.querySelectorAll('[data-action="cover"]')) button.setAttribute('aria-pressed', showCover);
    dialog.querySelectorAll('.story-meter span').forEach((bar, i) => bar.classList.toggle('on', !showCover && i <= index));
    dialog.querySelector('[data-action="prev"]').disabled = showCover || index === 0;
    dialog.querySelector('[data-action="next"]').disabled = !showCover && index === stops.length - 1;
    const modal = dialog.open;
    const active = modal ? dialog : desk;
    const inactive = modal ? desk : dialog;
    if (video) video.pause();
    inactive.querySelector('[data-scene]').replaceChildren();
    const scene = active.querySelector('[data-scene]');
    const items = showCover ? [] : attachmentsFor(stop);
    const pager = active.querySelector('[data-pager]');
    inactive.querySelector('[data-pager]').replaceChildren();
    pager.innerHTML = items.length > 1 ? `<button type="button" class="pill" data-action="prev-media"${mediaIndex === 0 ? ' disabled' : ''} aria-label="이전 사진 또는 영상">${icon('left', 16)}</button>
      <span aria-live="polite">${mediaIndex + 1} / ${items.length}</span>
      <button type="button" class="pill" data-action="next-media"${mediaIndex === items.length - 1 ? ' disabled' : ''} aria-label="다음 사진 또는 영상">${icon('right', 16)}</button>` : '';
    active.querySelector('[data-caption]').innerHTML = showCover ? '<h2>대표 사진</h2>' : caption(stop);
    scene.innerHTML = !modal && mobile.matches ? '' : mediaMarkup(showCover ? coverScene : { ...stop, media: items[mediaIndex] }, !modal);
    video = scene.querySelector('video');
    const currentVideo = video;
    video?.addEventListener('ended', () => { if (video === currentVideo) advance(); });
    const media = scene.querySelector('img,video');
    media?.addEventListener('error', () => {
      if (!media.isConnected) return;
      scene.innerHTML = '<div class="media-empty">이 장면을 불러오지 못했어요.</div>';
      video = null;
      schedule();
    }, { once: true });
    schedule();
  }

  function openStory(control) {
    if (dialog.open) return;
    returnFocus = control;
    dialog.showModal();
  }

  function select(next, control) {
    if (next < 0 || next >= stops.length) return;
    index = next;
    mediaIndex = 0;
    showCover = false;
    if (control && mobile.matches) openStory(control);
    render();
  }

  async function onClick(event) {
    const control = event.target.closest('[data-stop],[data-action],[data-reaction]');
    if (!control || !host.contains(control)) return;
    const { stop, action, reaction } = control.dataset;
    if (stop) return select(stops.findIndex(item => item.id === stop), control);
    if (reaction) {
      control.disabled = true;
      try { await actions.react(day.id, reaction); }
      finally { control.disabled = false; syncReactions(); }
      return;
    }
    switch (action) {
      case 'prev': select(index - 1); break;
      case 'next': select(showCover ? 0 : index + 1); break;
      case 'prev-media':
      case 'next-media':
        mediaIndex += action === 'prev-media' ? -1 : 1;
        render();
        break;
      case 'cover':
        if (mobile.matches) openStory(control);
        showCover = true;
        running = false;
        hasPlayed = false;
        render();
        break;
      case 'close': closeStory(); break;
      case 'share': actions.share(day); break;
      case 'peek': openStory(control); render(); break;
      case 'play':
        if (running) {
          running = false;
          schedule();
          break;
        }
        running = true;
        showCover = false;
        const opensStory = mobile.matches && !dialog.open;
        if (opensStory) openStory(control);
        if (!hasPlayed) {
          index = 0;
          mediaIndex = 0;
          hasPlayed = true;
          render();
        } else if (opensStory) {
          render();
        } else {
          schedule();
        }
        break;
    }
  }

  function onKey(event) {
    if (event.target.matches('.wedge[data-stop]') && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      select(stops.findIndex(stop => stop.id === event.target.dataset.stop), event.target);
    }
  }

  function closeStory(event) {
    event?.preventDefault();
    dialog.close();
    running = false;
    render();
    if (returnFocus?.isConnected) returnFocus.focus();
    else host.querySelector('[data-action="play"]')?.focus();
  }

  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);
  dialog.addEventListener('cancel', closeStory);
  mobile.addEventListener('change', render);
  syncReactions();
  render();
  return {
    syncReactions,
    destroy() {
      running = false;
      clearTimeout(timer);
      video?.pause();
      dialog.removeEventListener('cancel', closeStory);
      if (dialog.open) dialog.close();
      mobile.removeEventListener('change', render);
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
    },
  };
}
