import { $, addDays, shortDate, today, toast } from './util.js';
import { getPlan, savePlan } from './store.js';
import { track } from './track.js';
import { playStory } from '../daylog/story-launch.js';

const KAKAO_SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.2/kakao.min.js';
const KAKAO_INTEGRITY = 'sha384-zt/G7/KfaRQ9dT/QIkS0ujMtzouJqzuSJcXVQu50x0rl/+mD1dc70AeOejVbMD9E';
const loggedIn = () => document.documentElement.dataset.auth === 'in';

// 기본 날짜: 행사 코스는 행사 시작일(이미 시작했으면 오늘), 상시 코스는 이번 토요일(지났으면 오늘).
export function defaultDate(course, now = today()) {
  if (course.event) {
    const start = course.event.startDate > now ? course.event.startDate : now;
    return course.validUntil && start > course.validUntil ? course.validUntil : start;
  }
  const day = new Date(now + 'T00:00:00Z').getUTCDay();
  return day === 0 ? now : addDays(now, 6 - day);
}
export function viewSource(params = new URLSearchParams(location.search)) {
  if (params.get('ref') === 'share') return 'share';
  return ['home', 'event', 'plans'].includes(params.get('from')) ? params.get('from') : 'direct';
}
const shareId = () => Math.random().toString(36).slice(2, 10);

function loadKakao(key) {
  if (window.Kakao?.isInitialized?.()) return Promise.resolve(window.Kakao);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    Object.assign(script, { src: KAKAO_SDK, integrity: KAKAO_INTEGRITY, crossOrigin: 'anonymous', async: true });
    script.onload = () => { try { if (!window.Kakao.isInitialized()) window.Kakao.init(key); resolve(window.Kakao); } catch (error) { reject(error); } };
    script.onerror = reject;
    setTimeout(() => reject(new Error('timeout')), 6000);
    document.head.append(script);
  });
}

async function copy(url) {
  try { await navigator.clipboard.writeText(url); return true; }
  catch {
    const input = Object.assign(document.createElement('textarea'), { value: url });
    input.setAttribute('readonly', ''); input.style.position = 'fixed'; input.style.opacity = '0';
    document.body.append(input); input.select();
    const ok = document.execCommand?.('copy');
    input.remove();
    return Boolean(ok);
  }
}

export function mountCourse() {
  const course = JSON.parse($('#sl-course-data').textContent);
  const root = document.querySelector('[data-sl-course]');
  const params = new URLSearchParams(location.search);
  const source = viewSource(params);
  track('course_view', { courseId: course.slug, source });
  if (source === 'share') track('shared_link_open', { courseId: course.slug, shareId: params.get('sid') || null, loggedIn: loggedIn() });

  const saveButton = document.querySelector('[data-sl-save]');
  const showSaved = plan => {
    if (plan?.date && !saveButton.disabled) saveButton.textContent = `저장됨 · ${shortDate(plan.date)}`;
    const bookmark = document.querySelector('[data-sl-bookmark]');
    if (plan) { bookmark.textContent = '내 일정에서 보기'; bookmark.dataset.slGo = '/plans'; }
  };
  showSaved(getPlan(course.slug));

  document.querySelector('[data-sl-story]')?.addEventListener('click', event => {
    const story = course.story;
    void playStory(event.currentTarget, {
      source: 'course', title: story.title, stops: story.stops, cover: story.image,
      region: [story.area, story.author].filter(Boolean).join(' · '), actionLabel: course.departureUrl ? '내 배로 출항 준비' : '장소 살펴보기',
      onAction: () => {
        if (course.departureUrl) location.assign(course.departureUrl);
        else $('#sl-stops-title').scrollIntoView();
      },
      onShare: () => document.querySelector('[data-sl-share]')?.click(),
    });
  });
  const dialog = $('#sl-date');
  const form = $('#sl-date-form');
  saveButton.addEventListener('click', () => {
    form.date.value = getPlan(course.slug)?.date || defaultDate(course);
    dialog.showModal();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const date = form.date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const plan = savePlan(course, date);
    dialog.close();
    if (!plan) return toast('브라우저 저장소를 쓸 수 없어 저장하지 못했어요.');
    track('course_save_dated', { courseId: course.slug, date });
    showSaved(plan);
    toast(`${shortDate(date)} 일정으로 저장했어요. 내 일정에서 볼 수 있어요.`);
  });
  if (params.get('action') === 'save' && !saveButton.disabled) queueMicrotask(() => saveButton.click());
  root.querySelector('[data-sl-bookmark]').addEventListener('click', event => {
    if (event.currentTarget.dataset.slGo) return location.assign(event.currentTarget.dataset.slGo);
    const plan = savePlan(course, null);
    if (!plan) return toast('브라우저 저장소를 쓸 수 없어 저장하지 못했어요.');
    track('course_save_undated', { courseId: course.slug });
    showSaved(plan);
    toast('날짜 없이 찜했어요. 내 일정에서 날짜를 정할 수 있어요.');
  });

  document.querySelector('[data-sl-share]').addEventListener('click', async () => {
    const sid = shareId();
    const url = `${location.origin}/courses/${encodeURIComponent(course.slug)}?ref=share&sid=${sid}`;
    const key = root.dataset.kakaoKey;
    if (key) {
      try {
        const kakao = await loadKakao(key);
        const image = document.querySelector('meta[property="og:image"]')?.content;
        kakao.Share.sendDefault({
          objectType: 'feed',
          content: { title: course.title, description: course.timetable, imageUrl: image, link: { mobileWebUrl: url, webUrl: url } },
          buttons: [{ title: '코스 보기', link: { mobileWebUrl: url, webUrl: url } }],
        });
        track('course_share_kakao', { courseId: course.slug, shareId: sid });
        return;
      } catch { /* SDK를 쓸 수 없으면 링크 복사로 대체 */ }
    }
    if (await copy(url)) {
      track('course_share_copy', { courseId: course.slug, shareId: sid });
      toast('링크를 복사했어요. 카카오톡 대화창에 붙여 넣어 보내세요.');
    } else {
      window.prompt('아래 링크를 복사해 카카오톡으로 보내세요.', url);
      track('course_share_copy', { courseId: course.slug, shareId: sid });
    }
  });
}
