let activeStory;

export function closeStory() {
  activeStory?.close();
}

export async function playStory(trigger, options) {
  closeStory();
  const dialog = document.createElement('dialog');
  dialog.className = 'story-dialog';
  dialog.setAttribute('aria-label', options.title + ' 항해 스토리');
  const host = document.createElement('div');
  host.setAttribute('role', 'status');
  host.textContent = '항해 스토리를 여는 중입니다.';
  dialog.append(host);
  document.body.append(dialog);
  const controller = new AbortController();
  let player;
  const close = () => {
    if (dialog.open) dialog.close();
  };
  activeStory = dialog;
  dialog.addEventListener('close', () => {
    controller.abort();
    player?.destroy();
    if (activeStory === dialog) activeStory = null;
    dialog.remove();
    if (!activeStory && trigger?.isConnected) trigger.focus();
  }, { once:true });
  dialog.showModal();
  try {
    const [{ mountStory }, route] = await Promise.all([
      import('./story.js'), options.route || options.loadRoute?.(controller.signal),
    ]);
    if (!dialog.open || activeStory !== dialog) return;
    host.removeAttribute('role');
    player = mountStory(host, {
      ...options,
      route,
      videoEnabled: document.querySelector('#main')?.dataset.storyVideo === 'true',
      onClose: close,
      onAction: options.onAction && (() => { close(); options.onAction(); }),
      onSave: options.onSave && (() => { close(); options.onSave(); }),
    });
  } catch {
    if (!dialog.open) return;
    host.textContent = '항해 스토리를 불러오지 못했어요.';
    const button = document.createElement('button');
    button.className = 'button secondary';
    button.textContent = '닫기';
    button.addEventListener('click', close);
    host.append(button);
    button.focus();
  }
}

window.addEventListener('pagehide', closeStory);
