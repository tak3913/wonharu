import { boatSvg } from './boat-art.js';
import { icon } from './icons.js';
import { renderMap } from './map.js';
import { storySpeeds, storyTiming as timing } from './story-config.js';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const ease = value => value * value * (3 - 2 * value);
const xy = element => [Number(element.getAttribute('cx')), Number(element.getAttribute('cy'))];

function stopMedia(stop, source) {
  const photos = source === 'voyage' ? stop.photos ?? [] : stop.images?.length ? stop.images : stop.photos?.length ? stop.photos : [stop.image];
  const media = stop.media?.length ? stop.media
    : [...photos.map(item => ({ item, type: 'photo' })), ...(stop.videos ?? []).map(item => ({ item, type: 'video' }))];
  return media.map(entry => ({ type: entry.type, item: Object.hasOwn(entry, 'item') ? entry.item : entry }))
    .filter(entry => ['photo', 'video'].includes(entry.type) && entry.item);
}

function coordinate(stop) {
  return Number.isFinite(stop?.latitude) && Math.abs(stop.latitude) <= 90 && Number.isFinite(stop?.longitude) && Math.abs(stop.longitude) <= 180
    ? [stop.longitude, stop.latitude] : null;
}

export function createStoryScenes(stops, source = 'course', videoEnabled = true) {
  const scene = (type, stopIndex, duration, media = null) => ({ type, stopIndex, duration, media });
  const scenes = [scene('intro', -1, timing.intro)];
  stops.forEach((stop, index) => {
    if (index) {
      const a = coordinate(stops[index - 1]);
      const b = coordinate(stop);
      const minutes = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) * 95000 : 750;
      scenes.push(scene('travel', index, clamp(timing.travelMin + minutes, timing.travelMin, timing.travelMax)));
    }
    scenes.push(scene('arrival', index, timing.arrival));
    const media = stopMedia(stop, source).filter(entry => videoEnabled || entry.type === 'photo');
    if (!media.length) scenes.push(scene('empty', index, timing.empty));
    for (const item of media) scenes.push(scene(item.type, index, item.type === 'video' ? timing.videoMax : timing.photo, item));
  });
  scenes.push(scene('outro', stops.length, timing.outro));
  return scenes;
}

function polyline(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [previous, point] = [points[i - 1], points[i]];
    lengths.push(lengths[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1]));
  }
  return { points, lengths, length: lengths.at(-1) ?? 0 };
}

function positionAt({ points, lengths, length }, progress) {
  if (!points.length) return [200, 105, 0];
  if (points.length === 1 || !length) return [...points[0], 0];
  const distance = length * clamp(progress);
  let index = 1;
  while (index < points.length - 1 && lengths[index] < distance) index++;
  while (index < points.length - 1 && lengths[index] === lengths[index - 1]) index++;
  const [ax, ay] = points[index - 1];
  const [bx, by] = points[index];
  const ratio = (distance - lengths[index - 1]) / (lengths[index] - lengths[index - 1] || 1);
  return [ax + (bx - ax) * ratio, ay + (by - ay) * ratio, Math.atan2(by - ay, bx - ax) * 180 / Math.PI];
}

function routeOffsets(line, pins) {
  let from = 0;
  return pins.map(([x, y]) => {
    let closest = from;
    let best = Infinity;
    for (let i = from; i < line.points.length; i++) {
      const point = line.points[i];
      const distance = (x - point[0]) ** 2 + (y - point[1]) ** 2;
      if (distance < best) [closest, best] = [i, distance];
    }
    from = closest;
    return line.lengths[closest] ?? 0;
  });
}

function createChart(target, stops, route, tiles, boat) {
  const points = (Array.isArray(route) ? route : route?.points)?.filter(point =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90);
  const usableRoute = points?.length > 1 && stops.length > 1 && stops.every(coordinate);
  target.innerHTML = renderMap({ stops, route: usableRoute ? { points, travelMinutes: Number(route.travelMinutes) || 0 } : null, tiles });
  const svg = target.querySelector('svg');
  const routeLine = svg.querySelector('polyline');
  const projected = Array.from(routeLine.points, point => [point.x, point.y]);
  const pins = Array.from(svg.querySelectorAll('circle'), xy);
  const line = polyline(projected);
  const offsets = routeOffsets(line, pins);
  const caption = target.querySelector('figcaption');
  const credit = caption.querySelector('a');
  caption.textContent = usableRoute ? '계산된 경로를 바탕으로 재생해요.'
    : stops.length && stops.every(coordinate) ? '좌표를 직선으로 연결한 예상 항로예요.' : '코스의 방문 순서를 지도에 표시해요.';
  if (credit) caption.append(' · ', credit);
  svg.setAttribute('aria-label', '코스 경로 및 장소 순서');
  const map = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const images = svg.querySelectorAll(':scope > image');
  // renderMap puts its fixed boat and compass after the route line.
  images[images.length - 2]?.remove();
  svg.append(map);
  for (const child of Array.from(svg.children)) if (child !== map) map.append(child);
  routeLine.classList.add('story-path');
  routeLine.removeAttribute('stroke-dasharray');
  const completed = routeLine.cloneNode(false);
  completed.classList.add('story-path-complete');
  completed.setAttribute('pathLength', '1');
  routeLine.after(completed);
  const marker = document.createElementNS(svg.namespaceURI, 'g');
  marker.setAttribute('class', 'story-boat');
  marker.innerHTML = `<circle class="story-arrival-wave" r="6"/><circle class="story-arrival-wave story-arrival-wave-outer" r="12"/><g class="story-boat-icon">${boatSvg(boat?.design, boat?.equipment)}</g>`;
  const art = marker.querySelector('svg');
  art.setAttribute('x', '-26');
  art.setAttribute('y', '-46');
  art.setAttribute('width', '52');
  art.setAttribute('height', '49');
  map.append(marker);

  return (scene, progress, reducedMotion, overview) => {
    const stopIndex = clamp(scene.stopIndex, 0, stops.length - 1);
    const travel = scene.type === 'travel';
    const ratio = reducedMotion ? 1 : ease(progress);
    let [x, y] = pins[stopIndex] ?? [200, 105];
    let heading = 0;
    let along = offsets[stopIndex] ?? 0;
    if (travel && !reducedMotion) {
      const from = offsets[stopIndex - 1] ?? 0;
      if (along === from) {
        const [previousX, previousY] = pins[stopIndex - 1] ?? [x, y];
        x = previousX + (x - previousX) * ratio;
        y = previousY + (y - previousY) * ratio;
      } else {
        along = from + (along - from) * ratio;
        [x, y, heading] = positionAt(line, along / line.length);
      }
    }
    const zoom = reducedMotion || overview ? 1 : scene.type === 'intro' ? 1 + ratio * 0.42
      : scene.type === 'outro' ? 1 + (1 - ratio) * 0.42 : 1.42;
    const cameraX = 200 + (x - 200) * 0.52;
    const cameraY = 105 + (y - 105) * 0.45;
    map.setAttribute('transform', `translate(${(200 - cameraX) * (zoom - 1) * 2.4} ${(105 - cameraY) * (zoom - 1) * 2.4}) translate(200 105) scale(${zoom}) translate(-200 -105)`);
    marker.setAttribute('transform', `translate(${x} ${y})`);
    art.style.transform = reducedMotion || !travel ? '' : `rotate(${Math.sin(heading * Math.PI / 180) * 15}deg) scaleX(${Math.cos(heading * Math.PI / 180) < -0.25 ? -1 : 1})`;
    marker.style.setProperty('--wave', scene.type === 'arrival' ? String(1 - progress) : '0');
    completed.style.strokeDasharray = `${scene.type === 'outro' ? 1 : line.length ? along / line.length : 0} 1`;
  };
}

function mediaAddress(value) {
  if (typeof value !== 'string' || !value) return '';
  try {
    const url = new URL(value, window.location.origin);
    if (url.username || url.password) return '';
    return url.protocol === 'https:' || url.origin === window.location.origin && ['http:', 'blob:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function mediaObject(item) {
  return typeof item === 'string' ? { url: item } : item;
}

function makeButton(text, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.dataset.story = action;
  return button;
}

const fullscreenAvailable = element => typeof element?.requestFullscreen === 'function';

export function mountStory(root, {
  title, stops = [], cover, source = 'course', route, tiles, region, boat, mediaUrl,
  onClose, onAction, actionLabel, onShare, onSave, videoEnabled = true,
} = {}) {
  const controller = new AbortController();
  const listener = { signal: controller.signal };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const scenes = createStoryScenes(stops, source, videoEnabled);
  root.classList.add('sail-story');
  root.innerHTML = `<header class="story-header"><div class="story-heading"><span>SAIL Story</span><h2 data-story-title></h2></div>
    <div class="story-header-actions"><button type="button" data-story="camera">전체 경로</button>
    <button type="button" data-story="close" aria-label="항해 스토리 닫기">${icon('close')}</button></div></header>
    <div class="story-timeline"></div>
    <progress class="story-progress" max="1" value="0" aria-label="전체 재생 진행률"></progress>
    <div class="story-stage" data-scene="intro">
      <div class="story-chart"></div><div class="story-media"></div>
      <div class="story-overlay"><small class="story-kicker"></small><h3></h3><p></p><div class="story-summary" hidden></div><div class="story-actions" hidden></div></div>
    </div>
    <footer class="story-controls">
      <button type="button" data-story="previous" aria-label="이전 장소">이전</button>
      <button type="button" data-story="play">일시정지</button>
      <button type="button" data-story="next" aria-label="다음 장소">다음</button>
      <label class="story-speed"><span class="sr-only">재생 속도</span><select aria-label="재생 속도">${storySpeeds.map(speed => `<option value="${speed}"${speed === 1 ? ' selected' : ''}>${speed}×</option>`).join('')}</select></label>
      <button type="button" data-story="mute" aria-pressed="true">음소거</button>
      <button type="button" data-story="fullscreen" aria-pressed="false" aria-label="전체 화면">확대</button>
    </footer>`;
  const get = selector => root.querySelector(selector);
  const stage = get('.story-stage');
  const mediaTarget = get('.story-media');
  const progress = get('.story-progress');
  const timeline = get('.story-timeline');
  const actionTarget = get('.story-actions');
  const summary = get('.story-summary');
  const stopItems = stops.map((stop, index) => {
    const item = makeButton(String(index + 1), 'index:' + index);
    item.setAttribute('aria-label', `${index + 1}. ${stop.name || '장소'}`);
    timeline.append(item);
    return item;
  });
  if (!stops.length) timeline.hidden = true;
  get('[data-story-title]').textContent = title || '항해 스토리';
  actionTarget.append(makeButton('다시보기', 'restart'));
  if (onAction) actionTarget.append(makeButton(actionLabel || (source === 'voyage' ? '항해일지 보기' : '이 코스로 출항하기'), 'action'));
  if (onSave) actionTarget.append(makeButton('코스 저장', 'save'));
  if (onShare) actionTarget.append(makeButton('공유하기', 'share'));
  const drawChart = createChart(get('.story-chart'), stops, route, tiles, boat);

  let index = 0;
  let elapsed = 0;
  let duration = timing.intro;
  let frame;
  let timestamp;
  let muted = true;
  let speed = 1;
  let playing = true;
  let ended = false;
  let overview = false;
  let activeMedia;
  let leavingMedia;
  let summaryController;
  const firstSceneOf = stopIndex => scenes.findIndex(scene => scene.stopIndex === stopIndex && scene.type === 'arrival');

  function disposeMedia(current) {
    if (!current) return;
    current.controller.abort();
    if (current.element instanceof HTMLVideoElement) {
      current.element.pause();
      current.element.removeAttribute('src');
      current.element.removeAttribute('poster');
      current.element.load();
    }
    if (current.element instanceof HTMLImageElement) current.element.removeAttribute('src');
    current.element?.remove();
    current.cleanup?.();
  }

  function readMedia(item, stop, signal) {
    return Promise.resolve().then(() => mediaUrl ? mediaUrl(item, stop, { signal }) : item).then(value => {
      const entry = mediaObject(value);
      if (signal.aborted) {
        entry?.cleanup?.();
        return null;
      }
      if (!entry) return null;
      const url = mediaAddress(entry.url);
      if (!url) {
        entry.cleanup?.();
        return null;
      }
      return { url, poster: mediaAddress(entry.poster), cleanup: entry.cleanup };
    });
  }

  async function showSummary() {
    const sceneController = new AbortController();
    summaryController = sceneController;
    const media = stops.flatMap(stop => stopMedia(stop, source).filter(item => item.type === 'photo').map(entry => [entry.item, stop]));
    const photos = media.slice(0, 3);
    if (!photos.length && cover) photos.push([cover, undefined]);
    for (const [item, stop] of photos) {
      const entry = await readMedia(item, stop, sceneController.signal).catch(() => null);
      if (!entry) continue;
      sceneController.signal.addEventListener('abort', () => entry.cleanup?.(), { once: true });
      const image = new Image();
      image.alt = stop?.name || title || '항해 사진';
      image.addEventListener('load', () => { if (!sceneController.signal.aborted) summary.append(image); }, { once: true });
      image.src = entry.url;
    }
  }

  function setScene(next) {
    index = clamp(next, 0, scenes.length - 1);
    ended = false;
    elapsed = 0;
    timestamp = undefined;
    summaryController?.abort();
    summary.replaceChildren();
    const scene = scenes[index];
    duration = scene.duration;
    const stop = stops[scene.stopIndex];
    const copy = root.querySelector('.story-overlay');
    const intro = scene.type === 'intro';
    const outro = scene.type === 'outro';
    stage.dataset.scene = scene.type;
    stage.dataset.status = stop?.status || '';
    const label = source === 'voyage' ? '나의 항해 다시보기' : '코스 미리보기';
    copy.querySelector('.story-kicker').textContent = intro ? [region, `${stops.length}개 장소`, boat?.name].filter(Boolean).join(' · ')
      : outro ? label : `${scene.stopIndex + 1} / ${stops.length}${stop?.status === 'visited' ? ' · 방문 완료' : stop?.status === 'skipped' ? ' · 건너뛴 장소' : ''}`;
    const heading = intro ? title || '항해 스토리' : outro ? '항해를 마쳤어요' : scene.type === 'travel' ? `${stop?.name || '다음 장소'}로 이동 중` : stop?.name || '장소';
    copy.querySelector('h3').textContent = heading;
    copy.querySelector('p').textContent = intro || outro || scene.type === 'travel' ? '' : String((source === 'voyage' ? stop?.visitNote : stop?.note || stop?.description) || '');
    summary.hidden = !outro;
    actionTarget.hidden = !outro;
    if (outro) void showSummary();
    for (const [position, item] of stopItems.entries()) {
      if (position === scene.stopIndex) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    get('[data-story="previous"]').disabled = intro;
    get('[data-story="next"]').disabled = outro;

    disposeMedia(leavingMedia);
    leavingMedia = undefined;
    if (activeMedia?.element instanceof HTMLImageElement && activeMedia.ready && scene.media && !reduced.matches) {
      leavingMedia = activeMedia;
      leavingMedia.element.classList.add('story-media-leaving');
    } else disposeMedia(activeMedia);
    activeMedia = undefined;
    if (scene.media) void showMedia(scene.media, stop);
    updatePlayback();
    draw(0);
  }

  function failMedia(current) {
    if (activeMedia !== current) return;
    if (current.element instanceof HTMLVideoElement) {
      current.element.pause();
      if (current.poster && !current.usingPoster) {
        current.usingPoster = true;
        current.element.removeAttribute('src');
        current.element.load();
        current.element.remove();
        current.ready = false;
        duration = timing.photo;
        elapsed = 0;
        showImage(current, current.poster, current.stop);
        return;
      }
    }
    disposeMedia(current);
    activeMedia = undefined;
    disposeMedia(leavingMedia);
    leavingMedia = undefined;
    stage.dataset.scene = 'empty';
    get('.story-overlay p').textContent = '미디어를 불러오지 못했어요.';
    duration = timing.empty;
    elapsed = 0;
    schedule();
  }

  function showImage(current, url, stop) {
    const image = new Image();
    current.element = image;
    current.milliseconds = 0;
    image.alt = stop?.name ? stop.name + ' 사진' : '항해 사진';
    image.addEventListener('load', () => {
      current.ready = true;
      if (!playing) draw(clamp(elapsed / duration));
    }, { once: true, signal: current.controller.signal });
    image.addEventListener('error', () => failMedia(current), { once: true, signal: current.controller.signal });
    mediaTarget.append(image);
    image.src = url;
  }

  async function showMedia(media, stop) {
    const current = { controller: new AbortController(), element: null, ready: false, milliseconds: 0, stop };
    activeMedia = current;
    try {
      const entry = await readMedia(media.item, stop, current.controller.signal);
      if (activeMedia !== current) {
        entry?.cleanup?.();
        return;
      }
      if (!entry) return failMedia(current);
      current.cleanup = entry.cleanup;
      if (media.type === 'photo') return showImage(current, entry.url, stop);

      const video = document.createElement('video');
      current.element = video;
      current.poster = entry.poster || mediaAddress(mediaObject(media.item)?.poster);
      if (current.poster) video.poster = current.poster;
      video.playsInline = true;
      video.preload = 'auto';
      video.muted = muted;
      video.addEventListener('loadeddata', () => {
        const item = mediaObject(media.item);
        const full = Number.isFinite(video.duration) ? video.duration : timing.videoMax / 1000;
        current.start = clamp(Number(item?.from) || 0, 0, Math.max(0, full - 0.2));
        const end = clamp(Number(item?.to) || full, current.start, full);
        duration = clamp((end - current.start) * 1000, 250, timing.videoMax);
        current.ready = true;
        video.currentTime = current.start;
        updatePlayback();
      }, { once: true, signal: current.controller.signal });
      video.addEventListener('error', () => failMedia(current), { once: true, signal: current.controller.signal });
      video.addEventListener('ended', () => { elapsed = duration; schedule(); }, { signal: current.controller.signal });
      mediaTarget.append(video);
      video.src = entry.url;
    } catch {
      failMedia(current);
    }
  }

  function updateFullscreen() {
    const control = get('[data-story="fullscreen"]');
    const full = document.fullscreenElement === root || root.hasAttribute('data-expanded');
    control.setAttribute('aria-pressed', String(full));
    control.textContent = full ? '축소' : '확대';
    control.setAttribute('aria-label', full ? '일반 화면' : '전체 화면');
  }

  async function toggleFullScreen() {
    if (document.fullscreenElement === root) await document.exitFullscreen?.();
    else if (root.hasAttribute('data-expanded')) root.removeAttribute('data-expanded');
    else if (fullscreenAvailable(root)) {
      try { await root.requestFullscreen(); }
      catch { root.toggleAttribute('data-expanded'); }
    } else root.toggleAttribute('data-expanded');
    updateFullscreen();
  }

  function updatePlayback() {
    get('[data-story="play"]').textContent = ended ? '다시보기' : playing ? '일시정지' : '재생';
    const video = activeMedia?.element;
    if (video instanceof HTMLVideoElement) {
      video.muted = muted;
      video.playbackRate = speed;
      if (playing && activeMedia.ready && !document.hidden) {
        const current = activeMedia;
        video.play().catch(error => {
          if (activeMedia === current && playing && error?.name !== 'AbortError') failMedia(current);
        });
      } else video.pause();
    }
    schedule();
  }

  function draw(ratio) {
    const scene = scenes[index];
    drawChart(scene, ratio, reduced.matches, overview);
    const whole = (index + ratio) / scenes.length;
    progress.value = whole;
    if (activeMedia?.ready) {
      const opacity = reduced.matches || !playing && !elapsed ? 1 : clamp(elapsed / timing.transition);
      activeMedia.element.style.opacity = String(opacity);
      if (!reduced.matches && activeMedia.element instanceof HTMLImageElement) {
        activeMedia.element.style.transform = `translateX(${(ratio - 0.5) * 1.7}%) scale(${1.04 + ratio * 0.075})`;
      }
      if (opacity === 1) {
        disposeMedia(leavingMedia);
        leavingMedia = undefined;
      }
    }
    const stopIndex = scene.stopIndex;
    for (const [position, item] of stopItems.entries()) {
      let stopProgress = position < stopIndex ? 1 : 0;
      if (position === stopIndex) {
        const first = scenes.findIndex(entry => entry.stopIndex === position);
        const count = scenes.filter(entry => entry.stopIndex === position).length;
        stopProgress = (index - first + ratio) / count;
      }
      item.style.setProperty('--story-progress', stopProgress.toFixed(3));
    }
  }

  function step(time) {
    frame = undefined;
    if (!playing || document.hidden || controller.signal.aborted) return;
    const delta = timestamp === undefined ? 0 : Math.min(time - timestamp, 100);
    timestamp = time;
    const current = activeMedia;
    if (current && !current.ready) {
      current.milliseconds += delta;
      if (current.milliseconds > timing.videoLoad) failMedia(current);
    } else if (current?.element instanceof HTMLVideoElement) {
      const videoElapsed = Math.max(0, (current.element.currentTime - current.start) * 1000);
      if (videoElapsed > elapsed) current.milliseconds = 0;
      else current.milliseconds += delta;
      if (current.milliseconds > timing.videoStall) failMedia(current);
      else elapsed = Math.max(elapsed, videoElapsed);
    } else elapsed += delta * speed;
    draw(clamp(elapsed / duration));
    if (elapsed >= duration) {
      if (index < scenes.length - 1) setScene(index + 1);
      else {
        playing = false;
        ended = true;
        updatePlayback();
      }
    }
    schedule();
  }

  function schedule() {
    if (frame === undefined && playing && !document.hidden && !controller.signal.aborted) frame = requestAnimationFrame(step);
  }

  function destroy() {
    if (controller.signal.aborted) return;
    controller.abort();
    cancelAnimationFrame(frame);
    summaryController?.abort();
    disposeMedia(activeMedia);
    disposeMedia(leavingMedia);
    if (document.fullscreenElement === root) void document.exitFullscreen?.().catch(() => {});
    root.classList.remove('sail-story');
    root.removeAttribute('data-expanded');
    root.replaceChildren();
  }

  root.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.story;
    if (!action) return;
    const scene = scenes[index];
    if (action.startsWith('index:')) return setScene(firstSceneOf(Number(action.slice(6))));
    if (action === 'close') return onClose ? onClose() : destroy();
    if (action === 'action') return onAction?.();
    if (action === 'save') return onSave?.();
    if (action === 'share') return onShare?.();
    if (action === 'fullscreen') return void toggleFullScreen();
    if (action === 'camera') {
      overview = !overview;
      get('[data-story="camera"]').textContent = overview ? '배 중심' : '전체 경로';
      return draw(clamp(elapsed / duration));
    }
    if (action === 'mute') {
      muted = !muted;
      get('[data-story="mute"]').setAttribute('aria-pressed', String(muted));
      return updatePlayback();
    }
    if (action === 'previous' || action === 'next') {
      const stopIndex = scene.stopIndex + (action === 'previous' ? -1 : 1);
      return setScene(stopIndex < 0 ? 0 : stopIndex >= stops.length ? scenes.length - 1 : firstSceneOf(stopIndex));
    }
    if (action === 'restart' || action === 'play' && ended) {
      playing = true;
      return setScene(0);
    }
    if (action === 'play') {
      playing = !playing;
      timestamp = undefined;
      return updatePlayback();
    }
  }, listener);
  get('.story-speed select').addEventListener('change', event => {
    const selected = Number(event.target.value);
    if (storySpeeds.includes(selected)) speed = selected;
    updatePlayback();
  }, listener);
  reduced.addEventListener('change', () => draw(clamp(elapsed / duration)), listener);
  document.addEventListener('visibilitychange', () => {
    timestamp = undefined;
    updatePlayback();
  }, listener);
  document.addEventListener('fullscreenchange', updateFullscreen, listener);
  root.addEventListener('keydown', event => {
    if (event.target instanceof HTMLSelectElement) return;
    const action = { ArrowLeft: 'previous', ArrowRight: 'next' }[event.key];
    if (!action) return;
    event.preventDefault();
    get(`[data-story="${action}"]`).click();
  }, listener);

  setScene(0);
  return { destroy };
}
