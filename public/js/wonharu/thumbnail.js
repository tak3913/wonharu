export function videoThumbnail(url, signal) {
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
        const scale = Math.min(1, 180 / Math.max(video.videoWidth, video.videoHeight));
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
