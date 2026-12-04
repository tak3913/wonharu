import { $, dateRange, escape, toast } from './util.js';
import { track } from './track.js';
import { playStory } from '../daylog/story-launch.js';

// 홈 코스 영역: 인기 코스 3개(큰 카드) + 지역별 작은 카드. 카드를 누르면 SAIL Story(숏츠형 재생기)가 열리고
// 끝에서 [이 코스 체험하기] [코스 저장] [공유하기]를 고를 수 있다.
let courses = [], hood = '';
const minutes = value => !value ? '' : `${value >= 60 ? Math.floor(value / 60) + '시간' : ''}${value % 60 ? ' ' + value % 60 + '분' : ''}`.trim();
const meta = course => [course.area, minutes(course.duration), course.stopCount ? `${course.stopCount}곳` : ''].filter(Boolean).join(' · ');
const cover = (course, extra = '') => course.image ? `<img src="${escape(course.image)}" alt="" ${extra} decoding="async">`
  : `<span class="sl-cover-text" aria-hidden="true"><b>${escape(course.area || '서울')}</b>${escape(course.stops.map(stop => stop.kind).filter(Boolean).slice(0, 3).join(' · '))}</span>`;

function bigCard(course, index) {
  return `<button type="button" class="sl-big-card" data-story="${escape(course.slug)}" aria-label="${escape(course.title)} 코스 영상처럼 보기">
  ${cover(course, `loading="${index ? 'lazy' : 'eager'}"`)}
  <span class="sl-play" aria-hidden="true">▶</span>
  <span class="sl-big-copy">${course.event ? `<span class="sl-chip sl-chip-event">${escape(course.event.title)} · ${escape(dateRange(course.event.startDate, course.event.endDate))}</span>` : ''}
  <strong>${escape(course.title)}</strong><small>${escape(course.author)} · ${escape(meta(course))}</small></span></button>`;
}
function smallCard(course) {
  return `<button type="button" class="sl-small-card" data-story="${escape(course.slug)}" aria-label="${escape(course.title)} 코스 영상처럼 보기">
  <span class="sl-small-cover">${cover(course, 'loading="lazy"')}</span><span class="sl-play small" aria-hidden="true">▶</span>
  <span><strong>${escape(course.title)}</strong><small>${escape(meta(course))}</small></span></button>`;
}

function upcomingCard(course) {
  return `<button type="button" class="sl-upcoming-card" data-story="${escape(course.slug)}" aria-label="${escape(course.title)} 코스 영상처럼 보기">
  <span class="sl-dday">D-${course.opensInDays}</span>
  <span class="sl-upcoming-copy"><small>${escape(course.event?.title || '')} · ${escape(dateRange(course.opensOn, course.event?.endDate || course.opensOn))}</small>
  <strong>${escape(course.title)}</strong><small>${escape(meta(course))}</small></span><span class="sl-play" aria-hidden="true">▶</span></button>`;
}
function renderUpcoming() {
  const list = courses.filter(course => course.upcoming).sort((a, b) => a.opensInDays - b.opensInDays);
  const section = document.querySelector('.sl-upcoming');
  section.hidden = !list.length;
  $('#sl-upcoming').innerHTML = list.map(upcomingCard).join('');
}
function renderPopular() {
  const target = $('#sl-popular');
  target.removeAttribute('aria-busy');
  const popular = courses.filter(course => !course.upcoming);
  const registered = popular.some(course => course.source === 'database' && course.recommendation);
  const displayed = registered ? popular.filter(course => course.recommendation) : popular.slice(0, 3);
  target.innerHTML = displayed.length ? displayed.map(bigCard).join('')
    : '<div class="sl-empty"><p>아직 추천 항로가 없어요.</p></div>';
}
function renderMemberCourses() {
  const list = courses.filter(course => course.source === 'database' && !course.recommendation).slice(0, 4);
  document.querySelector('[data-member-courses]').hidden = !list.length;
  $('#sl-member-courses').innerHTML = list.map(smallCard).join('');
}
function renderRegions() {
  const target = $('#sl-region-courses');
  const list = courses.filter(course => !hood || course.neighborhood === hood || (hood === 'yeonnam-mangwon' && ['yeonnam', 'mangwon'].includes(course.neighborhood)) || (hood === 'seongsu' && course.neighborhood === 'seongsu'));
  target.innerHTML = list.length ? list.map(smallCard).join('') : '<div class="sl-empty"><p>이 지역 코스를 준비하고 있어요.</p></div>';
}

async function share(course) {
  const sid = Math.random().toString(36).slice(2, 10);
  const url = `${location.origin}/courses/${encodeURIComponent(course.slug)}?ref=share&sid=${sid}`;
  try {
    if (navigator.share) { await navigator.share({ title: course.title, url }); track('course_share_copy', { courseId: course.slug, shareId: sid }); return; }
    await navigator.clipboard.writeText(url);
    track('course_share_copy', { courseId: course.slug, shareId: sid });
    toast('링크를 복사했어요. 카카오톡 대화창에 붙여 넣어 보내세요.');
  } catch { /* 사용자가 공유 창을 닫음 */ }
}

function open(trigger, course) {
  track('course_view', { courseId: course.slug, source: 'home' });
  void playStory(trigger, {
    source: 'course', title: course.title, stops: course.stops, cover: course.image,
    region: [course.area, course.author].filter(Boolean).join(' · '),
    actionLabel: course.source === 'database' && !course.upcoming ? '내 배로 출항 준비' : '코스 상세 보기',
    onAction: () => location.assign(course.experienceUrl),
    onSave: () => location.assign(course.detailUrl + '?from=home&action=save'),
    onShare: () => share(course),
  });
}

export async function mountCourses() {
  document.querySelector('[data-course-hoods]').addEventListener('click', event => {
    const button = event.target.closest('[data-hood]');
    if (!button) return;
    hood = button.dataset.hood;
    for (const item of event.currentTarget.querySelectorAll('[data-hood]')) item.setAttribute('aria-pressed', String(item === button));
    renderRegions();
  });
  document.querySelector('main').addEventListener('click', event => {
    const card = event.target.closest('[data-story]');
    const course = card && courses.find(item => item.slug === card.dataset.story);
    if (course) open(card, course);
  });
  try {
    const response = await fetch('/api/sailro/courses');
    if (!response.ok) throw new Error(String(response.status));
    ({ courses } = await response.json());
  } catch { courses = []; }
  renderPopular();
  renderMemberCourses();
  renderUpcoming();
  renderRegions();
}
export const courseEventLabel = course => course.event ? `${course.event.title} · ${dateRange(course.event.startDate, course.event.endDate)}` : '';
