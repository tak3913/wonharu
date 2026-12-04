import assert from 'node:assert/strict';
import { withDaylogBrowser } from './daylog-browser-fixture.js';

await withDaylogBrowser(6, async ({ checks }) => {
  const { navigate, command, evaluate, wait, click, resize, screenshot, checkWidth, waitText } = checks;
  await resize(1440, 960);
  await navigate('/discover', '#main');
  await evaluate(`(async () => {
    const { mountStory } = await import('/js/daylog/story.js');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/css/story.css';
    document.head.append(css);
    const dialog = document.createElement('dialog');
    dialog.className = 'story-dialog';
    const root = document.createElement('div');
    dialog.append(root);
    document.body.append(dialog);
    const samples = {
      first: '/assets/daylog/river.webp',
      next: '/assets/daylog/forest.webp',
      empty: '/assets/daylog/missing.png',
    };
    const color = document.createElement('canvas');
    color.width = 32;
    color.height = 32;
    const context = color.getContext('2d');
    context.fillStyle = '#54A7D1';
    context.fillRect(0, 0, 32, 32);
    const stream = color.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const clip = await new Promise(resolve => {
      recorder.ondataavailable = event => resolve(event.data);
      recorder.start();
      setTimeout(() => { context.fillRect(0, 0, 16, 16); }, 160);
      setTimeout(() => { recorder.stop(); stream.getTracks().forEach(track => track.stop()); }, 650);
    });
    window.storyActions = [];
    const player = mountStory(root, {
      title: '서울의 푸른 오후',
      source: 'course',
      region: '성동구',
      boat: { name: '푸른 배', design: 'white' },
      stops: [
        { name: '서울숲', latitude: 37.55, longitude: 127.04, note: '조용한 숲길', media: [
          { type: 'photo', url: 'first' }, { type: 'video', url: 'clip' }, { type: 'photo', url: 'next' },
        ] },
        { name: '성수 전시관', latitude: 37.54, longitude: 127.055, media: [{ type: 'video', url: 'empty', poster: samples.next }] },
        { name: '한강 끝', latitude: 37.53, longitude: 127.06 },
      ],
      route: { points: [[127.04,37.55],[127.042,37.544],[127.049,37.548],[127.055,37.54],[127.06,37.53]] },
      mediaUrl: async (item, stop, { signal }) => {
        const entry = typeof item === 'string' ? { url: item } : item;
        if (signal.aborted) return null;
        if (entry.url === 'clip') {
          const url = URL.createObjectURL(clip);
          return { url, cleanup: () => { URL.revokeObjectURL(url); window.storyActions.push('cleanup'); } };
        }
        return { url: samples[entry.url], poster: entry.poster };
      },
      onClose: () => dialog.close(),
      onAction: () => storyActions.push('action'),
      onShare: () => storyActions.push('share'),
    });
    dialog.addEventListener('close', () => { player.destroy(); dialog.remove(); });
    dialog.showModal();
  })()`);
  assert.match(await evaluate('document.querySelector(".story-chart figcaption").textContent'), /계산된 경로/);
  await screenshot('desktop-story-intro');

  await wait(() => evaluate('document.querySelector(".story-stage").dataset.scene === "photo"'), 'photo');
  await wait(() => evaluate('document.querySelector(".story-media img")?.naturalWidth > 0'), 'photo shown');
  await waitText('.story-overlay p', /조용한 숲길/);
  await screenshot('desktop-story-photo');
  assert.equal(await checks.visible('.story-controls, [data-story="mute"]'), false);
  const tap = async (zone, touch = false) => {
    const { x, y, width, height } = await evaluate('document.querySelector(".story-stage").getBoundingClientRect().toJSON()');
    const point = { x: x + width * zone, y: y + height / 2 };
    if (touch) {
      await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
      await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
    }
  };
  await tap(0.5);
  await checks.waitFor('.story-pause:not([hidden])');
  const paused = await evaluate('document.querySelector(".story-progress").value');
  await new Promise(resolve => setTimeout(resolve, 260));
  assert.equal(await evaluate('document.querySelector(".story-progress").value'), paused);
  await tap(0.87);
  await checks.waitFor('[data-scene="video"] video');
  await tap(0.12);
  await checks.waitFor('[data-scene="photo"] img');
  await evaluate('document.querySelector("[data-story=play]").dispatchEvent(new KeyboardEvent("keydown", { key:"ArrowRight", bubbles:true }))');
  await checks.waitFor('[data-scene="video"] video');
  assert.equal(await evaluate('document.querySelector(".story-media video").muted'), true);
  await tap(0.5);

  await wait(() => evaluate('document.querySelector(".story-stage").dataset.scene === "travel"'), 'following route');
  const start = await evaluate('document.querySelector(".story-boat").getAttribute("transform")');
  await wait(() => evaluate('document.querySelector(".story-boat").getAttribute("transform") !== ' + JSON.stringify(start)), 'boat moves');
  await screenshot('desktop-story-travel');
  await wait(() => evaluate('document.querySelector(".story-stage").dataset.scene === "video" && document.querySelector(".story-media img")?.naturalWidth > 0'), 'broken video falls back to photo');

  for (const width of [1440, 1280, 1024, 768, 430, 390, 375, 320]) {
    await checkWidth(width,'story');
    assert.equal(await evaluate('document.querySelectorAll(".story-taps button").length'), 3);
  }
  await resize(390, 844);
  await command('Emulation.setEmulatedMedia', { features: [{ name:'prefers-reduced-motion', value:'reduce' }] });
  await click('[data-story="index:2"]');
  await tap(0.87, true);
  await waitText('.story-overlay h3', /항해를 마쳤어요/);
  await screenshot('mobile-story-outro');
  await click('[data-story="action"]');
  await click('[data-story="share"]');
  await click('[data-story="close"]');
  await wait(() => evaluate('!document.querySelector(".sail-story")'), 'player cleanup');
  const actions = await evaluate('storyActions');
  assert.ok(actions.includes('cleanup'));
  assert.deepEqual(actions.slice(-2), ['action', 'share']);
  assert.deepEqual(checks.errors, []);
  console.log('PASS Chrome SAIL Story: route motion, photos, real local WebM, failed-video poster, click, touch, reduced motion, eight widths and cleanup');
});
