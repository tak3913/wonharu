import { CLIP_SECONDS, VIDEO_LIMIT } from './model.js';
import { icon } from './art.js';

const FRAME_HEADROOM = .045;
const metadataError = '영상 길이를 확인하지 못했어요. 브라우저에서 재생되는 MP4 또는 WebM 파일을 골라주세요.';
const asTime = value => {
  const tenths = Math.round(value * 10);
  return Math.floor(tenths / 600) + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
};

function mediaEvent(video, type, run = () => {}) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController();
    const options = { once: true, signal: controller.signal };
    const done = error => {
      clearTimeout(timer);
      controller.abort();
      if (error) reject(error); else resolve();
    };
    const timer = setTimeout(() => done(new Error(metadataError)), 7000);
    video.addEventListener(type, () => done(), options);
    video.addEventListener('error', () => done(new Error(metadataError)), options);
    try { run(); } catch (error) { done(error); }
  });
}

async function loadVideo(video, url) {
  await mediaEvent(video, 'loadedmetadata', () => { video.src = url; });
  // WebM recordings without a duration header reveal their length after seeking to the end.
  if (video.duration === Infinity) await mediaEvent(video, 'seeked', () => { video.currentTime = 1e8; });
  if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) throw new Error(metadataError);
  await seek(video, 0);
}

async function seek(video, seconds) {
  if (Math.abs(video.currentTime - seconds) > .003 || video.seeking) {
    await mediaEvent(video, 'seeked', () => { video.currentTime = seconds; });
  }
  if (video.readyState < 2) await mediaEvent(video, 'loadeddata');
}

const formats = ['video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'];
const recorderFormat = () => globalThis.MediaRecorder && formats.find(format => MediaRecorder.isTypeSupported(format));

async function recordClip(url, start, length) {
  const format = recorderFormat();
  const canvas = document.createElement('canvas');
  if (!format || !canvas.captureStream) throw new Error('이 브라우저에서는 영상 구간을 저장할 수 없어요. 3초 이하의 MP4 또는 WebM을 선택해주세요.');

  const player = document.createElement('video');
  player.preload = 'auto';
  player.playsInline = true;
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  const audio = Audio ? new Audio() : null;
  let audioTimeout;
  const audioReady = audio && Promise.race([
    audio.resume().then(() => true, () => false),
    new Promise(resolve => { audioTimeout = setTimeout(() => resolve(false), 1200); }),
  ]);
  let stream, recorder, frame, deadline, stopWait;
  try {
    await loadVideo(player, url);
    await seek(player, start);
    const scale = Math.min(1, 720 / Math.max(player.videoWidth, player.videoHeight));
    canvas.width = Math.max(2, Math.floor(player.videoWidth * scale / 2) * 2);
    canvas.height = Math.max(2, Math.floor(player.videoHeight * scale / 2) * 2);
    const context = canvas.getContext('2d', { alpha: false });
    const draw = () => context.drawImage(player, 0, 0, canvas.width, canvas.height);
    draw();
    stream = canvas.captureStream(30);
    if (audio && await audioReady) {
      const destination = audio.createMediaStreamDestination();
      audio.createMediaElementSource(player).connect(destination);
      for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    } else player.muted = true;

    recorder = new MediaRecorder(stream, { mimeType: format, videoBitsPerSecond: 1_800_000, audioBitsPerSecond: 96_000 });
    const chunks = [];
    const complete = new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('영상을 다듬지 못했어요. 다른 영상을 선택해주세요.'));
    });
    const clipEnd = start + length - (length >= CLIP_SECONDS ? FRAME_HEADROOM : 0);
    await player.play();
    recorder.start();
    const end = new Promise((resolve, reject) => {
      stopWait = resolve;
      player.addEventListener('ended', resolve, { once: true });
      deadline = setTimeout(() => reject(new Error('영상 재생이 멈췄어요. 다시 시도해주세요.')), 9000);
      function next() {
        if (player.currentTime >= clipEnd || player.ended) { player.pause(); resolve(); return; }
        draw();
        frame = requestAnimationFrame(next);
      }
      frame = requestAnimationFrame(next);
    });
    await Promise.race([end, complete]);
    if (recorder.state !== 'inactive') recorder.stop();
    await complete;
    const clip = new Blob(chunks, { type: recorder.mimeType.split(';')[0] });
    if (!clip.size || clip.size > VIDEO_LIMIT) throw new Error('클립을 저장할 수 없어요. 조금 더 짧은 구간으로 다시 시도해주세요.');
    return clip;
  } finally {
    stopWait?.();
    clearTimeout(deadline);
    clearTimeout(audioTimeout);
    cancelAnimationFrame(frame);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream?.getTracks().forEach(track => track.stop());
    player.pause();
    player.removeAttribute('src');
    player.load();
    if (audio) void audio.close().catch(() => {});
  }
}

async function verifiedClip(url, start, length) {
  const probe = document.createElement('video');
  const measure = async clip => {
    const url = URL.createObjectURL(clip);
    try {
      await loadVideo(probe, url);
      return probe.duration;
    } finally {
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
    }
  };
  const clip = await recordClip(url, start, length);
  const duration = await measure(clip);
  if (duration <= CLIP_SECONDS) return clip;
  const shorter = length - (duration - CLIP_SECONDS) - FRAME_HEADROOM;
  if (shorter >= .25) {
    const retry = await recordClip(url, start, shorter);
    if (await measure(retry) <= CLIP_SECONDS) return retry;
  }
  throw new Error('저장한 영상이 3초를 넘었어요. 구간을 조금 짧게 골라주세요.');
}

export async function chooseVideoClip(dialog, file, force = false) {
  const originalUrl = URL.createObjectURL(file);
  dialog.innerHTML = `<section class="clip-content"><h2 id="clip-title">영상 다듬기</h2>
    <video playsinline preload="auto" aria-label="선택한 구간 미리보기"></video>
    <div class="clip-controls">
      <label>시작 위치<input type="range" name="clip-start" min="0" step=".05"></label>
      <label>클립 길이<input type="range" name="clip-length" min=".25" step=".05"></label>
      <output></output><button type="button" class="pill" data-preview-clip>${icon('play', 16)} 구간 미리보기</button>
    </div>
    <p role="status"></p>
    <footer><button type="button" class="pill" data-clip-cancel>취소</button>
    <button type="button" class="crayon pink" data-clip-apply>${icon('scissors', 18)} 이 구간 붙이기</button></footer>
  </section>`;
  const preview = dialog.querySelector('video');
  try {
    await loadVideo(preview, originalUrl);
    if (!force && file.size <= VIDEO_LIMIT && preview.duration <= CLIP_SECONDS
        && ['video/mp4', 'video/webm'].includes(file.type)) return file;

    const duration = preview.duration;
    const start = dialog.querySelector('[name="clip-start"]');
    const length = dialog.querySelector('[name="clip-length"]');
    const play = dialog.querySelector('[data-preview-clip]');
    const apply = dialog.querySelector('[data-clip-apply]');
    const cancel = dialog.querySelector('[data-clip-cancel]');
    const status = dialog.querySelector('[role="status"]');
    const output = dialog.querySelector('output');
    const controls = [start, length, play, apply, cancel];
    const maximum = Math.min(CLIP_SECONDS, duration);
    length.min = String(Math.min(maximum, .25));
    length.max = String(maximum);
    length.value = String(maximum);
    length.disabled = maximum <= .25;
    start.value = '0';
    let busy = false, frame = 0, playing = false, version = 0;
    const selectedLength = () => Number(length.value);
    const selectedStart = () => Number(start.value);
    const stopPreview = () => {
      version++;
      playing = false;
      cancelAnimationFrame(frame);
      preview.pause();
      play.innerHTML = `${icon('play', 16)} 구간 미리보기`;
    };
    function rangeChanged() {
      stopPreview();
      start.max = String(Math.max(0, duration - selectedLength()));
      start.disabled = Number(start.max) === 0;
      output.textContent = `${asTime(selectedStart())}–${asTime(selectedStart() + selectedLength())} / 전체 ${asTime(duration)}`;
      preview.currentTime = selectedStart();
    }
    rangeChanged();
    start.addEventListener('input', rangeChanged);
    length.addEventListener('input', rangeChanged);
    play.addEventListener('click', async () => {
      if (playing) { stopPreview(); return; }
      const active = ++version;
      const from = selectedStart(), until = from + selectedLength();
      try {
        await seek(preview, from);
        if (active !== version) return;
        await preview.play();
        if (active !== version) { preview.pause(); return; }
        playing = true;
        play.innerHTML = `${icon('pause', 16)} 미리보기 정지`;
        function loop() {
          if (!playing || active !== version) return;
          if (preview.currentTime >= until || preview.ended) {
            preview.currentTime = from;
            void preview.play().catch(stopPreview);
          }
          frame = requestAnimationFrame(loop);
        }
        frame = requestAnimationFrame(loop);
      } catch { status.textContent = '미리보기를 재생하지 못했어요.'; }
    });

    if (!recorderFormat() || !HTMLCanvasElement.prototype.captureStream) {
      apply.disabled = true;
      status.textContent = '이 브라우저에서는 영상 구간을 저장할 수 없어요. 3초 이하의 MP4 또는 WebM을 선택해주세요.';
    }
    dialog.showModal();
    return await new Promise(resolve => {
      const finish = value => {
        stopPreview();
        dialog.close();
        resolve(value);
      };
      cancel.addEventListener('click', () => finish(null));
      dialog.oncancel = event => { event.preventDefault(); if (!busy) finish(null); };
      apply.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        stopPreview();
        const disabled = controls.map(control => control.disabled);
        controls.forEach(control => { control.disabled = true; });
        status.textContent = '선택한 구간을 다듬고 있어요…';
        try { finish(await verifiedClip(originalUrl, selectedStart(), selectedLength())); }
        catch (error) { status.textContent = error.message; }
        finally {
          busy = false;
          controls.forEach((control, i) => { control.disabled = disabled[i]; });
        }
      });
    });
  } finally {
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
    URL.revokeObjectURL(originalUrl);
    dialog.oncancel = null;
  }
}
