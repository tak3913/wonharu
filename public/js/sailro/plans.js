import { $, dateRange, escape, shortDate, today, toast } from './util.js';
import { readPlans, removePlan, updatePlan } from './store.js';
import { mountSurvey } from './survey.js';

function status(plan, now) {
  if (plan.trip?.completedAt) return ['done', '다녀옴'];
  if (plan.trip?.startedAt) return ['active', '진행 중'];
  if (!plan.date) return ['wish', '날짜 미정'];
  return plan.date < now ? ['past', '지난 일정'] : plan.date === now ? ['today', '오늘'] : ['upcoming', '예정'];
}
const rank = { active: 0, today: 1, upcoming: 2, wish: 3, past: 4, done: 5 };

function card(plan, now) {
  const [kind, label] = status(plan, now);
  const course = plan.course;
  const start = kind === 'active' ? '이어서 진행하기' : kind === 'done' ? '브라우저 기록 보기' : '';
  return `<li class="sl-plan" data-plan="${escape(course.slug)}">
  <p class="sl-plan-top"><span class="sl-plan-status ${kind}">${label}</span><span>${plan.date ? escape(shortDate(plan.date)) : '날짜 미정'}</span></p>
  <h2><a href="/courses/${encodeURIComponent(course.slug)}?from=plans">${escape(course.title)}</a></h2>
  ${course.event ? `<p class="sl-hint">${escape(course.event.title)} · ${escape(dateRange(course.event.startDate, course.event.endDate))}</p>` : ''}
  <p class="sl-plan-timetable">${escape(course.timetable)}</p>
  <div class="sl-plan-actions">${start ? `<a class="button primary" href="/trip/${encodeURIComponent(course.slug)}">${start}</a>` : ''}
  ${kind === 'done' ? '' : `<label class="sl-plan-date"><span class="sr-only">날짜 바꾸기</span><input type="date" value="${escape(plan.date || '')}" min="${now}" data-plan-date></label>`}
  <button type="button" class="button secondary" data-plan-remove>삭제</button></div></li>`;
}

export function mountPlans() {
  const target = $('#sl-plans');
  function render() {
    const now = today();
    const plans = Object.values(readPlans()).filter(plan => plan?.course?.slug)
      .sort((a, b) => rank[status(a, now)[0]] - rank[status(b, now)[0]] || String(a.date || '9').localeCompare(String(b.date || '9')));
    target.innerHTML = plans.length ? `<ul class="sl-plan-list">${plans.map(plan => card(plan, now)).join('')}</ul>`
      : '<div class="sl-empty"><p>아직 저장한 코스가 없어요.</p><a class="button primary" href="/discover">항로 둘러보기</a></div>';
    mountSurvey($('#sl-survey'), plans, now);
  }
  target.addEventListener('change', event => {
    const input = event.target.closest('[data-plan-date]');
    if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(input.value)) return;
    const slug = input.closest('[data-plan]').dataset.plan;
    updatePlan(slug, plan => ({ ...plan, date: input.value, survey: undefined }));
    toast(`${shortDate(input.value)}로 바꿨어요.`);
    render();
  });
  target.addEventListener('click', event => {
    const remove = event.target.closest('[data-plan-remove]');
    if (!remove) return;
    const slug = remove.closest('[data-plan]').dataset.plan;
    if (!confirm('내 일정에서 이 코스를 지울까요?')) return;
    removePlan(slug);
    render();
  });
  render();
}
