// 세일로 2주 검증 화면 진입점. 기존 화면은 /js/daylog/app.js가 맡는다.
const page = document.querySelector('#main')?.dataset.page || '';
const mounts = {
  'sailro-home': () => import('./home.js').then(module => module.mountHome()),
  'sailro-course': () => import('./course.js').then(module => module.mountCourse()),
  'sailro-plans': () => import('./plans.js').then(module => module.mountPlans()),
  'sailro-trip': () => import('./trip.js').then(module => module.mountTrip()),
};
mounts[page]?.();
document.addEventListener('click', event => {
  const dismiss = event.target.closest('dialog [data-dismiss]');
  if (dismiss) dismiss.closest('dialog')?.close();
});
