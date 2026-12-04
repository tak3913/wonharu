// 세일로 2주 검증 화면 진입점. 기존 화면은 /js/daylog/app.js가 맡는다.
const page = document.querySelector('#main')?.dataset.page || '';
if (page === 'sailro-home') import('./home.js').then(module => module.mountHome());
