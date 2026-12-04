import { escapeHtml as e } from './seo.js';
import { neighborhoods } from './sailro-flags.js';
import { durationLabel, expired, seoulToday, summaryText, timetableText, wonLabel } from './curated-courses.js';

// 세일로 검증 화면(서버 렌더링). 자바스크립트 없이도 내용과 공유 미리보기가 나온다.
const weekday = ['일', '월', '화', '수', '목', '금', '토'];
export const shortDate = value => {
  const date = new Date(value + 'T00:00:00Z');
  return `${date.getUTCMonth() + 1}.${date.getUTCDate()}(${weekday[date.getUTCDay()]})`;
};
export const dateRange = (start, end) => start === end ? shortDate(start) : `${shortDate(start)} ~ ${shortDate(end)}`;
const verifiedLabel = value => { const [, m, d] = value.split('-').map(Number); return `${m}월 ${d}일 확인`; };
const hoodLabel = id => neighborhoods().find(item => item.id === id)?.label || '';
export const eventHref = id => id?.startsWith('db:') ? '/events/' + id.slice(3) : null;
const jsonScript = (id, value) => `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`;

// 좌표가 있으면 실제 위치 비율로, 없으면 한 줄로 핀을 놓는 정적 지도. 외부 지도 키가 없어도 동작한다.
export function courseMapSvg(stops) {
  const width = 340, height = 190, pad = 34;
  const located = stops.every(stop => Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) && stops.length > 1;
  let points;
  if (located) {
    const lat0 = stops.reduce((sum, stop) => sum + stop.lat, 0) / stops.length;
    const xs = stops.map(stop => stop.lng * Math.cos(lat0 * Math.PI / 180)), ys = stops.map(stop => -stop.lat);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = Math.min((width - pad * 2) / Math.max(maxX - minX, 1e-6), (height - pad * 2) / Math.max(maxY - minY, 1e-6));
    const offX = (width - (maxX - minX) * scale) / 2, offY = (height - (maxY - minY) * scale) / 2;
    points = xs.map((x, index) => [offX + (x - minX) * scale, offY + (ys[index] - minY) * scale]);
  } else {
    points = stops.map((_, index) => [stops.length === 1 ? width / 2 : pad + index * (width - pad * 2) / (stops.length - 1), height / 2 + (index % 2 ? 22 : -22)]);
  }
  const round = value => Math.round(value * 10) / 10;
  const segments = points.slice(0, -1).map(([x1, y1], index) => {
    const [x2, y2] = points[index + 1];
    const minutes = stops[index].walkMinutesToNext;
    const label = Number.isInteger(minutes) ? `도보 ${minutes}분` : '';
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    return `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" class="sl-map-line"/>`
      + (label ? `<g class="sl-map-walk"><rect x="${round(mx - 27)}" y="${round(my - 10)}" width="54" height="20" rx="10"/><text x="${round(mx)}" y="${round(my + 4)}">${label}</text></g>` : '');
  }).join('');
  const pins = points.map(([x, y], index) => `<g class="sl-map-pin"><circle cx="${round(x)}" cy="${round(y)}" r="13"/><text x="${round(x)}" y="${round(y + 5)}">${index + 1}</text></g>`).join('');
  const description = stops.map((stop, index) => `${index + 1}. ${stop.name}${Number.isInteger(stop.walkMinutesToNext) ? `, 다음 장소까지 도보 ${stop.walkMinutesToNext}분` : ''}`).join(' ');
  return `<svg class="sl-map-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${e('코스 지도: ' + description)}" preserveAspectRatio="xMidYMid meet">
<rect class="sl-map-bg" x="0" y="0" width="${width}" height="${height}" rx="14"/>${segments}${pins}</svg>`;
}

function stopCard(stop, index, total) {
  const links = [
    stop.naverPlaceUrl ? `<a href="${e(stop.naverPlaceUrl)}" target="_blank" rel="noopener noreferrer">네이버에서 영업시간 보기</a>` : '',
    stop.kakaoPlaceUrl ? `<a href="${e(stop.kakaoPlaceUrl)}" target="_blank" rel="noopener noreferrer">카카오에서 영업시간 보기</a>` : '',
  ].filter(Boolean).join('');
  return `<li class="sl-stop" id="stop-${stop.order}">
<img src="${e(stop.photo)}" alt="" width="96" height="96" loading="${index ? 'lazy' : 'eager'}" decoding="async">
<div class="sl-stop-body"><p class="sl-stop-meta"><span class="sl-stop-no" aria-hidden="true">${stop.order}</span><time>${e(stop.arriveAt)}</time> 도착 권장 · ${e(stop.kind)}</p>
<h3>${e(stop.name)}</h3>
<p class="sl-stop-links">${links}</p>
<p class="sl-stop-checked">${e(verifiedLabel(stop.lastVerifiedAt))}</p>
${stop.alternative ? `<p class="sl-stop-alt">대체 장소: ${stop.alternative.url ? `<a href="${e(stop.alternative.url)}" target="_blank" rel="noopener noreferrer">${e(stop.alternative.name)}</a>` : e(stop.alternative.name)}</p>` : ''}
${index < total - 1 && Number.isInteger(stop.walkMinutesToNext) ? `<p class="sl-stop-walk">다음 장소까지 도보 ${stop.walkMinutesToNext}분</p>` : ''}</div></li>`;
}

// 클라이언트(public/js/sailro/app.js)가 저장·공유·출발에 쓰는 최소 정보.
export const courseClientData = course => ({
  slug: course.slug, title: course.title, type: course.type, eventId: course.eventId || null,
  event: course.event || null, validUntil: course.validUntil || null, summary: summaryText(course), timetable: timetableText(course),
  stops: course.stops.map(({ order, name, kind, arriveAt }) => ({ order, name, kind, arriveAt })),
});

export function courseBody(course, { today = seoulToday() } = {}) {
  const ended = expired(course, today);
  const href = eventHref(course.eventId);
  const eventLine = course.event
    ? `<p class="sl-event-line"><span class="sl-chip">행사</span>${href ? `<a href="${href}">${e(course.event.title)}</a>` : `<span>${e(course.event.title)}</span>`}<span class="sl-dot">·</span><span>${e(dateRange(course.event.startDate, course.event.endDate))}</span></p>`
    : `<p class="sl-event-line"><span class="sl-chip">상시 코스</span><span>${e(hoodLabel(course.neighborhood))}</span></p>`;
  return `<article class="sl-course frame" data-sl-course="${e(course.slug)}">
<header class="sl-course-head">${eventLine}<h1>${e(course.title)}</h1>
${ended ? '<p class="sl-ended" role="note">행사가 끝난 코스예요. 기록용으로만 볼 수 있어요.</p>' : ''}
<p class="sl-summary"><span>총 <strong>${e(durationLabel(course.totalDuration))}</strong></span><span>1인 <strong>${e(wonLabel(course.budgetPerPerson))}</strong></span><span>장소 <strong>${course.stops.length}곳</strong></span></p></header>
<ol class="sl-timetable" aria-label="시간표">${course.stops.map(stop => `<li><a href="#stop-${stop.order}"><time>${e(stop.arriveAt)}</time><span>${e(stop.kind)}</span>${stop.kind === stop.name ? '' : `<small>${e(stop.name)}</small>`}</a></li>`).join('')}</ol>
<figure class="sl-map">${courseMapSvg(course.stops)}<figcaption>번호 순서대로 이동해요. 도보 시간은 운영팀이 확인한 대략적인 값이에요.</figcaption></figure>
<section class="sl-stops" aria-labelledby="sl-stops-title"><h2 id="sl-stops-title">장소 ${course.stops.length}곳</h2><ol>${course.stops.map((stop, index) => stopCard(stop, index, course.stops.length)).join('')}</ol></section>
<p class="sl-course-summary">${e(course.summary)}</p>
<div class="sl-secondary-actions"><button type="button" class="button secondary" data-sl-bookmark>날짜 없이 찜만 하기</button><a class="button secondary" href="/trip/${e(course.slug)}" data-sl-start>오늘 바로 출발하기</a></div>
</article>
<div class="sl-sticky" role="group" aria-label="코스 저장과 공유"><div class="frame sl-sticky-inner">
<button type="button" class="button primary" data-sl-save${ended ? ' disabled' : ''}>날짜 정해서 저장</button>
<button type="button" class="button sl-kakao" data-sl-share>카톡으로 보내기</button></div></div>
<dialog id="sl-date" class="day-dialog" aria-labelledby="sl-date-title"><header><h2 id="sl-date-title">언제 갈까요?</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">×</button></header>
<form id="sl-date-form"><p>${e(course.title)}</p><label>방문 날짜<input name="date" type="date" required min="${today}"${course.validUntil && course.type === 'limited' ? ` max="${course.validUntil}"` : ''}></label>
<p class="sl-hint">저장하면 '내 일정'에서 다시 볼 수 있어요. 로그인 없이 이 브라우저에 저장돼요.</p><button class="button primary" type="submit">이 날짜로 저장</button></form></dialog>
${jsonScript('sl-course-data', courseClientData(course))}`;
}

export function courseMeta(course) {
  const description = `${timetableText(course)} · ${summaryText(course)}${course.event ? ` · ${course.event.title} ${dateRange(course.event.startDate, course.event.endDate)}` : ''}`;
  return { slug: course.slug, description: description.slice(0, 200), image: course.image || course.stops[0].photo };
}
