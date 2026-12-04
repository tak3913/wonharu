import { $, dateRange, escape, toast } from './util.js';
import { track } from './track.js';
import { playStory } from '../daylog/story-launch.js';

// 홈 코스 영역: 인기 코스 3개(큰 카드) + 지역별 작은 카드. 카드를 누르면 SAIL Story(숏츠형 재생기)가 열리고
// 끝에서 [이 코스 체험하기] [코스 저장] [공유하기]를 고를 수 있다.
let courses = [], hood = '';
const minutes = value => !value ? '' : `${value >= 60 ? Math.floor(value / 60) + '시간' : ''}${value % 60 ? ' ' + value % 60 + '분' : ''}`.trim();
const meta = course => [course.area, minutes(course.duration), course.stopCount ? `${course.stopCount}곳` : ''].filter(Boolean).join(' · ');
const image = value => escape(value || '/assets/daylog/photo-fallback.svg');

function bigCard(course, index) {
  return `<button type="button" class="sl-big-card" data-story="${escape(course.slug)}" aria-label="${escape(course.title)} 코스 영상처럼 보기">
  <img src="${image(course.image)}" alt="" loading="${index ? 'lazy' : 'eager'}" decoding="async">
  <span class="sl-play" aria-hidden="true">▶</span>
  <span class="sl-big-copy">${course.event ? `<span class="sl-chip sl-chip-event">${escape(course.event.title)} · ${escape(dateRange(course.event.startDate, course.event.endDate))}</span>` : ''}
  <strong>${escape(course.title)}</strong><small>${escape(course.author)} · ${escape(meta(course))}</small></span></button>`;
}
function smallCard(course) {
  return `<button type="button" class="sl-small-card" data-story="${escape(course.slug)}" aria-label="${escape(course.title)} 코스 영상처럼 보기">
  <img src="${image(course.image)}" alt="" loading="lazy" decoding="async"><span class="sl-play small" aria-hidden="true">▶</span>
  <span><strong>${escape(course.title)}</strong><small>${escape(meta(course))}</small></span></button>`;
}

function renderPopular() {
  const target = $('#sl-popular');
  target.removeAttribute('aria-busy');
  target.innerHTML = courses.length ? courses.slice(0, 3).map(bigCard).join('')
    : '<div class="sl-empty"><p>곧 첫 데이트 코스가 올라와요.</p></div>';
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
    actionLabel: '이 코스 체험하기',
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
  renderRegions();
}
export const courseEventLabel = course => course.event ? `${course.event.title} · ${dateRange(course.event.startDate, course.event.endDate)}` : '';
