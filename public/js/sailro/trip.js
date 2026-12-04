import { $, toast } from './util.js';
import { activeTrip, getPlan, readPhoto, updatePlan, writePhoto } from './store.js';
import { track } from './track.js';

// 사진은 긴 변 720px JPEG로 줄여 이 브라우저에만 저장한다. 위치(EXIF 포함)는 읽지도 보내지도 않는다.
function shrink(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) });
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    image.src = url;
  });
}

export function mountTrip() {
  const course = JSON.parse($('#sl-course-data').textContent);
  const root = document.querySelector('[data-sl-trip]');
  const progress = root.querySelector('.sl-trip-progress');

  function begin() {
    const plan = getPlan(course.slug);
    if (plan?.trip?.startedAt) return render();
    const started = updatePlan(course.slug, current => ({ ...(current || { course, date: null, savedAt: new Date().toISOString() }), course,
      trip: { startedAt: new Date().toISOString(), checks: {}, completedAt: null } }));
    if (!started) return toast('브라우저 저장소를 쓸 수 없어 진행 상황을 저장하지 못해요.');
    track('trip_start', { courseId: course.slug });
    render();
  }
  function render() {
    const plan = getPlan(course.slug);
    const checks = plan?.trip?.checks || {};
    for (const item of root.querySelectorAll('[data-order]')) {
      const order = item.dataset.order;
      const done = Boolean(checks[order]);
      const button = item.querySelector('[data-check]');
      button.setAttribute('aria-pressed', String(done));
      button.disabled = Boolean(plan?.trip?.completedAt);
      button.textContent = done ? '다녀옴 ✓' : '다녀옴';
      button.className = 'button sl-check ' + (done ? 'primary' : 'secondary');
      item.classList.toggle('done', done);
      const photo = readPhoto(course.slug, order);
      const preview = item.querySelector('[data-photo-preview]');
      preview.hidden = !photo; if (photo) preview.src = photo;
    }
    const count = Object.keys(checks).length;
    const completed = plan?.trip?.completedAt;
    progress.textContent = completed ? `코스를 완료했어요. ${count}/${course.stops.length}곳 다녀옴` : `${count}/${course.stops.length}곳 다녀옴`;
    const finish = root.querySelector('[data-trip-complete]');
    finish.disabled = Boolean(completed);
    finish.textContent = completed ? '완료한 코스예요' : count === course.stops.length ? '코스 완료' : '여기까지 하고 완료';
  }

  root.addEventListener('click', event => {
    const check = event.target.closest('[data-check]');
    if (check) {
      const order = check.dataset.check;
      let added = false;
      updatePlan(course.slug, plan => {
        const checks = { ...(plan.trip?.checks || {}) };
        if (checks[order]) delete checks[order]; else { checks[order] = { at: new Date().toISOString() }; added = true; }
        return { ...plan, trip: { ...plan.trip, checks } };
      });
      if (added) track('stop_check', { courseId: course.slug, stopOrder: Number(order) });
      return render();
    }
    if (event.target.closest('[data-trip-complete]')) {
      const plan = updatePlan(course.slug, current => ({ ...current, trip: { ...current.trip, completedAt: new Date().toISOString() } }));
      track('trip_complete', { courseId: course.slug, visited: Object.keys(plan?.trip?.checks || {}).length, total: course.stops.length });
      toast('수고했어요! 다녀온 코스로 저장했어요.');
      render();
    }
  });
  root.addEventListener('change', async event => {
    const input = event.target.closest('[data-photo]');
    if (!input?.files?.[0]) return;
    try {
      const dataUrl = await shrink(input.files[0]);
      if (!writePhoto(course.slug, input.dataset.photo, dataUrl)) toast('사진을 저장할 공간이 부족해요. 체크는 그대로 남아요.');
      render();
    } catch { toast('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'); }
    input.value = '';
  });

  // 다른 코스를 진행 중이면 이어서 할지, 끝내고 새로 출발할지 묻는다.
  if (getPlan(course.slug)?.trip?.completedAt) return render();
  const other = activeTrip();
  if (other && other.course.slug !== course.slug) {
    const dialog = $('#sl-trip-existing');
    dialog.querySelector('[data-existing-title]').textContent = '진행 중: ' + other.course.title;
    dialog.querySelector('[data-existing-link]').href = '/trip/' + encodeURIComponent(other.course.slug);
    dialog.querySelector('[data-trip-replace]').addEventListener('click', () => {
      updatePlan(other.course.slug, plan => ({ ...plan, trip: { ...plan.trip, completedAt: new Date().toISOString(), endedEarly: true } }));
      dialog.close();
      begin();
    }, { once: true });
    render();
    dialog.showModal();
  } else begin();
}
