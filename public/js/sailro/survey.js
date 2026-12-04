import { addDays, escape, toast } from './util.js';
import { updatePlan } from './store.js';
import { track } from './track.js';

// 다음 날 방문 확인: 날짜를 정해 저장한 코스의 다음 날부터 7일 동안, 답하지 않았으면 한 줄 질문을 띄운다.
const answers = [['visited', '다녀왔어요'], ['partial', '일부만'], ['missed', '못 갔어요']];
export function pendingSurvey(plans, now) {
  return plans.filter(plan => plan.date && !plan.survey && plan.date < now && plan.date >= addDays(now, -7))
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
const dayWord = (date, now) => addDays(date, 1) === now ? '어제' : `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

export function mountSurvey(target, plans, now) {
  if (!target) return;
  const plan = pendingSurvey(plans, now);
  if (!plan) { target.innerHTML = ''; return; }
  const course = plan.course;
  target.innerHTML = `<section class="sl-survey" aria-labelledby="sl-survey-q"><p id="sl-survey-q">${dayWord(plan.date, now)} ${escape(course.title)} 코스 다녀오셨나요?</p>
  <div class="sl-survey-options" role="group" aria-labelledby="sl-survey-q">${answers.map(([value, label]) => `<button type="button" class="button secondary" data-answer="${value}" aria-pressed="false">${label}</button>`).join('')}</div>
  <form class="sl-survey-memo" hidden><label for="sl-survey-text">바꾼 곳이나 아쉬웠던 점이 있나요?</label><textarea id="sl-survey-text" maxlength="300" placeholder="선택 사항이에요"></textarea>
  <div class="sl-survey-options"><button class="button primary" type="submit">보내기</button><button class="button secondary" type="button" data-skip>건너뛰기</button></div></form></section>`;
  let answer = null;
  const form = target.querySelector('form');
  const finish = memo => {
    track('visit_survey', { courseId: course.slug, answer, memo: memo || undefined, plannedDate: plan.date });
    updatePlan(course.slug, current => ({ ...current, survey: { answer, memo: memo || '', at: new Date().toISOString() } }));
    target.innerHTML = '';
    toast('답해 주셔서 고마워요!');
  };
  target.querySelector('.sl-survey-options').addEventListener('click', event => {
    const button = event.target.closest('[data-answer]');
    if (!button) return;
    answer = button.dataset.answer;
    for (const item of target.querySelectorAll('[data-answer]')) item.setAttribute('aria-pressed', String(item === button));
    form.hidden = false;
    form.querySelector('textarea').focus();
  });
  form.addEventListener('submit', event => { event.preventDefault(); finish(form.querySelector('textarea').value.trim()); });
  form.querySelector('[data-skip]').addEventListener('click', () => finish(''));
}
