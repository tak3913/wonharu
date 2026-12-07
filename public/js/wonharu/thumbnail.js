import { representativeMedia } from './model.js';

export function videoThumbnail(url, signal, maxSize = 360) {
  return new Promise(resolve => {
    if (signal.aborted) { resolve(null); return; }
    const video = document.createElement('video');
    const events = new AbortController();
    const timer = setTimeout(() => finish(null), 6000);
    function finish(result) {
      if (events.signal.aborted) return;
      clearTimeout(timer);
      events.abort();
      video.removeAttribute('src');
      video.load();
      resolve(result);
    }
    signal.addEventListener('abort', () => finish(null), { once: true, signal: events.signal });
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.addEventListener('loadeddata', () => {
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSize / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/webp', .82));
      } catch { finish(null); }
    }, { signal: events.signal });
    video.addEventListener('error', () => finish(null), { signal: events.signal });
    video.src = url;
  });
}

export function dialVideoFrames(onChange) {
  const frames = new Map();
  const pending = new Map();
  return {
    frames,
    sync(stops) {
      const urls = new Set(stops.map(representativeMedia)
        .filter(media => media?.type.startsWith('video/') && media.url).map(media => media.url));
      for (const [url, active] of pending) {
        if (!urls.has(url)) { pending.delete(url); active.abort(); }
      }
      for (const url of frames.keys()) if (!urls.has(url)) frames.delete(url);
      for (const url of urls) {
        if (frames.has(url) || pending.has(url)) continue;
        const active = new AbortController();
        pending.set(url, active);
        void videoThumbnail(url, active.signal).then(frame => {
          if (active.signal.aborted) return;
          pending.delete(url);
          frames.set(url, frame);
          if (frame) onChange();
        });
      }
    },
    destroy() {
      for (const active of pending.values()) active.abort();
      pending.clear();
      frames.clear();
    },
  };
}
