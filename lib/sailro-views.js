import { escapeHtml as e } from './seo.js';
import { configKakaoKey, neighborhoods } from './sailro-flags.js';
import { durationLabel, expired, seoulToday, summaryText, timetableText, toStoryCourse, wonLabel } from './curated-courses.js';
import { BRAND } from '../public/js/brand.js';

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
${stop.photo ? `<img src="${e(stop.photo)}" alt="" width="96" height="96" loading="${index ? 'lazy' : 'eager'}" decoding="async">` : `<span class="sl-noimg" aria-hidden="true">${stop.order}</span>`}
<div class="sl-stop-body"><p class="sl-stop-meta"><span class="sl-stop-no" aria-hidden="true">${stop.order}</span><time>${e(stop.arriveAt)}</time> 도착 권장 · ${e(stop.kind)}</p>
<h3>${e(stop.name)}</h3>
${stop.note ? `<p class="sl-stop-note">“${e(stop.note)}”</p>` : ''}<p class="sl-stop-links">${links}</p>
<p class="sl-stop-checked">${e(verifiedLabel(stop.lastVerifiedAt))}</p>
${stop.alternative ? `<p class="sl-stop-alt">대체 장소: ${stop.alternative.url ? `<a href="${e(stop.alternative.url)}" target="_blank" rel="noopener noreferrer">${e(stop.alternative.name)}</a>` : e(stop.alternative.name)}</p>` : ''}
${index < total - 1 && Number.isInteger(stop.walkMinutesToNext) ? `<p class="sl-stop-walk">다음 장소까지 도보 ${stop.walkMinutesToNext}분</p>` : ''}</div></li>`;
}

// 클라이언트(public/js/sailro/app.js)가 저장·공유·출발에 쓰는 최소 정보.
export const courseClientData = (course, departureUrl) => ({
  slug: course.slug, title: course.title, type: course.type, eventId: course.eventId || null,
  event: course.event || null, validUntil: course.validUntil || null, summary: summaryText(course), timetable: timetableText(course),
  stops: course.stops.map(({ order, name, kind, arriveAt }) => ({ order, name, kind, arriveAt })),
  story: toStoryCourse(course), departureUrl,
});

export function courseBody(course, { today = seoulToday(), departureUrl } = {}) {
  const ended = expired(course, today);
  const href = eventHref(course.eventId);
  const eventLine = course.event
    ? `<p class="sl-event-line"><span class="sl-chip">행사</span>${href ? `<a href="${href}">${e(course.event.title)}</a>` : `<span>${e(course.event.title)}</span>`}<span class="sl-dot">·</span><span>${e(dateRange(course.event.startDate, course.event.endDate))}</span></p>`
    : `<p class="sl-event-line"><span class="sl-chip">상시 코스</span><span>${e(hoodLabel(course.neighborhood))}</span></p>`;
  return `<article class="sl-course frame" data-sl-course="${e(course.slug)}"${courseAttributes()}>
<header class="sl-course-head">${eventLine}<h1>${e(course.title)}</h1>
<p class="sl-author">${e(course.author?.name || '세일로 에디터')}의 코스${course.author?.intro ? ` · ${e(course.author.intro)}` : ''}</p>
<button type="button" class="sl-story-button" data-sl-story>${course.image || course.stops.find(stop => stop.photo) ? `<img src="${e(course.image || course.stops.find(stop => stop.photo).photo)}" alt="" width="64" height="64">` : '<span class="sl-noimg" aria-hidden="true">▶</span>'}<span><strong>항해 스토리 보기</strong><small>방문 순서와 장소를 미리 살펴봐요</small></span></button>
${ended ? '<p class="sl-ended" role="note">행사가 끝난 코스예요. 기록용으로만 볼 수 있어요.</p>' : ''}
${course.event?.startDate > today ? `<p class="sl-upcoming-note" role="note">${e(shortDate(course.event.startDate))} 오픈 예정 · 지금 날짜를 정해 저장해 두세요</p>` : ''}
<p class="sl-summary"><span>총 <strong>${e(durationLabel(course.totalDuration))}</strong></span><span>1인 <strong>${e(wonLabel(course.budgetPerPerson))}</strong></span><span>장소 <strong>${course.stops.length}곳</strong></span></p></header>
<ol class="sl-timetable" aria-label="시간표">${course.stops.map(stop => `<li><a href="#stop-${stop.order}"><time>${e(stop.arriveAt)}</time><span>${e(stop.kind)}</span>${stop.kind === stop.name ? '' : `<small>${e(stop.name)}</small>`}</a></li>`).join('')}</ol>
<figure class="sl-map">${courseMapSvg(course.stops)}<figcaption>번호 순서대로 이동해요. 도보 시간은 운영팀이 확인한 대략적인 값이에요.</figcaption></figure>
<section class="sl-stops" aria-labelledby="sl-stops-title"><h2 id="sl-stops-title">장소 ${course.stops.length}곳</h2><ol>${course.stops.map((stop, index) => stopCard(stop, index, course.stops.length)).join('')}</ol></section>
<p class="sl-course-summary">${e(course.summary)}</p>
<div class="sl-secondary-actions"><button type="button" class="button secondary" data-sl-bookmark>날짜 없이 찜만 하기</button>
${departureUrl ? `<a class="button primary" href="${e(departureUrl)}">내 배로 출항 준비</a>` : '<a class="button secondary" href="/discover">다른 항로 둘러보기</a>'}</div>
${!departureUrl && !ended ? '<p class="sl-hint">이 항로는 미리보기와 일정 저장을 지원해요.</p>' : ''}
</article>
<div class="sl-sticky" role="group" aria-label="코스 저장과 공유"><div class="frame sl-sticky-inner">
<button type="button" class="button primary" data-sl-save${ended ? ' disabled' : ''}>날짜 정해서 저장</button>
<button type="button" class="button sl-kakao" data-sl-share>카톡으로 보내기</button></div></div>
<dialog id="sl-date" class="day-dialog" aria-labelledby="sl-date-title"><header><h2 id="sl-date-title">언제 갈까요?</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">×</button></header>
<form id="sl-date-form"><p>${e(course.title)}</p><label>방문 날짜<input name="date" type="date" required min="${course.event?.startDate > today ? course.event.startDate : today}"${course.validUntil && course.type === 'limited' ? ` max="${course.validUntil}"` : ''}></label>
<p class="sl-hint">저장하면 '내 일정'에서 다시 볼 수 있어요. 로그인 없이 이 브라우저에 저장돼요.</p><button class="button primary" type="submit">이 날짜로 저장</button></form></dialog>
${jsonScript('sl-course-data', courseClientData(course, departureUrl))}`;
}

export function courseMeta(course) {
  const description = `${timetableText(course)} · ${summaryText(course)}${course.event ? ` · ${course.event.title} ${dateRange(course.event.startDate, course.event.endDate)}` : ''}`;
  // 카카오톡 링크 미리보기는 JPG·PNG가 안전하다. WebP뿐이면 브랜드 공유 이미지로 대체한다.
  const image = [course.image, ...course.stops.map(stop => stop.photo)].find(src => /\.(jpe?g|png)(\?.*)?$/i.test(src || '')) || BRAND.shareImage;
  return { slug: course.slug, description: description.slice(0, 200), image };
}

// 홈: 추천 항로 미리보기, 지역별 코스, 이번 주 서울 행사.
// 코스·행사 목록은 /api/sailro/courses, /api/sailro/weekend를 받아 public/js/sailro/home.js가 채운다.
// 브랜드 문구(public/js/brand.js)를 그대로 쓴다. 서비스 아이덴티티이므로 화면 작업에서 바꾸지 않는다.
export const HOME_TITLE = `${BRAND.name} — ${BRAND.slogan}`;
export const HOME_DESCRIPTION = BRAND.description;
export function homeBody({ eventSearch = true, range }) {
  const hoods = neighborhoods();
  const skeleton = (count, kind) => `<div class="${kind} sl-skeleton" aria-hidden="true"></div>`.repeat(count);
  return `<section class="sl-hero"><div class="frame"><p class="sl-hero-sub">${e(BRAND.introduction)}</p>
<h1>${e(BRAND.slogan)}</h1>
<p class="sl-hero-description">${e(BRAND.description)}</p></div></section>
<section class="frame sl-popular" aria-labelledby="sl-popular-title"><div class="sl-section-head"><h2 id="sl-popular-title">추천 항로</h2><p>항해 스토리에서 장소와 방문 순서를 미리 살펴보세요.</p></div>
<div id="sl-popular" class="sl-popular-list" aria-live="polite" aria-busy="true">${skeleton(3, 'sl-big-card')}</div></section>
<section class="frame sl-upcoming" aria-labelledby="sl-upcoming-title" hidden><div class="sl-section-head"><h2 id="sl-upcoming-title">곧 열리는 행사 코스</h2><p>행사 시작일 이후로 방문 날짜를 정할 수 있어요.</p></div>
<div id="sl-upcoming" class="sl-upcoming-list"></div></section>
<section class="frame sl-regions" aria-labelledby="sl-members-title" hidden data-member-courses><div class="sl-section-head"><h2 id="sl-members-title">탐험가가 만든 항로</h2><a class="text-link" href="/discover">항로 모두 보기</a></div>
<div id="sl-member-courses" class="sl-small-grid"></div></section>
<section class="frame sl-regions" aria-labelledby="sl-regions-title"><div class="sl-section-head"><h2 id="sl-regions-title">지역별 코스</h2></div>
<div class="sl-hoods" role="group" aria-label="지역 선택" data-course-hoods><button type="button" data-hood="" aria-pressed="true">전체</button>${hoods.map(hood => `<button type="button" data-hood="${e(hood.id)}" aria-pressed="false">${e(hood.label)}</button>`).join('')}</div>
<div id="sl-region-courses" class="sl-small-grid" aria-live="polite">${skeleton(4, 'sl-small-card')}</div></section>
<section class="frame sl-weekend" aria-labelledby="sl-weekend-title">
<div class="sl-weekend-head"><h2 id="sl-weekend-title">이번 주 서울 행사 모음 <small>${e(dateRange(range.from, range.to))}</small></h2>
<div class="sl-hoods sl-hoods-small" role="group" aria-label="행사 동네 선택" data-event-hoods><button type="button" data-hood="" aria-pressed="true">전체</button>${hoods.map(hood => `<button type="button" data-hood="${e(hood.id)}" aria-pressed="false">${e(hood.label)}</button>`).join('')}</div></div>
<div id="sl-events" class="sl-event-list" aria-live="polite" aria-busy="true">${skeleton(3, 'sl-event-card')}<p class="sr-only" role="status">이번 주 행사를 불러오는 중입니다.</p></div>
<noscript><p>목록을 보려면 JavaScript를 켜주세요. <a href="/events">공개 행사 목록</a>에서도 볼 수 있어요.</p></noscript>
<button type="button" class="button secondary sl-more" id="sl-more" hidden>이번 주 행사 더 보기</button>
${eventSearch ? '<a class="text-link" href="/explore">지역별 행사 둘러보기</a>' : ''}</section>`;
}

// 내 일정: 이 브라우저에 저장한 코스(날짜 저장·찜·진행 중·다녀옴). 내용은 public/js/sailro/plans.js가 채운다.
export const plansBody = () => `<section class="frame sl-plans"><h1>내 일정</h1>
<div class="editor-actions"><a class="button secondary" href="/calendar">달력 보기</a><a class="button secondary" href="/my-log?tab=schedule">계정에 저장한 항로</a></div>
<div id="sl-survey" aria-live="polite"></div>
<div id="sl-plans" aria-live="polite"><p class="sl-hint" role="status">저장한 코스를 불러오는 중입니다.</p></div>
<noscript><p>내 일정을 보려면 JavaScript를 켜주세요.</p></noscript>
<p class="sl-hint">로그인 없이 이 브라우저에 저장돼요. 다른 기기나 브라우저에서는 보이지 않아요.</p></section>`;

const kakaoKey = () => [process.env.SAILRO_KAKAO_JS_KEY, configKakaoKey(), process.env.DAYLOG_KAKAO_JS_KEY].find(value => /^[0-9a-f]{32}$/i.test(value || '')) || '';
export const courseAttributes = () => kakaoKey() ? ` data-kakao-key="${e(kakaoKey())}"` : '';

// 출발하기: 장소 목록이 체크리스트가 된다. 위치 확인은 하지 않는다. 체크·사진은 이 브라우저에만 저장된다.
export function tripBody(course) {
  return `<section class="frame sl-trip" data-sl-trip="${e(course.slug)}">
<p class="sl-event-line"><a href="/courses/${e(course.slug)}">← 코스 보기</a></p>
<h1>${e(course.title)}</h1>
<p class="sl-hint">도착하면 [다녀옴]을 눌러 주세요. 사진은 원하면 1장만 남길 수 있어요. 위치 권한은 필요 없어요.</p>
<ol class="sl-checklist">${course.stops.map(stop => `<li data-order="${stop.order}">
<div class="sl-check-head"><span class="sl-stop-no" aria-hidden="true">${stop.order}</span><div><strong>${e(stop.name)}</strong><small>${e(stop.arriveAt)} · ${e(stop.kind)}</small></div>
<button type="button" class="button secondary sl-check" data-check="${stop.order}" aria-pressed="false">다녀옴</button></div>
<div class="sl-photo"><label class="sl-photo-pick">사진 1장 올리기(선택)<input type="file" accept="image/*" data-photo="${stop.order}"></label><img alt="${e(stop.name)}에서 남긴 사진" hidden data-photo-preview="${stop.order}"></div></li>`).join('')}</ol>
<p class="sl-trip-progress" role="status" aria-live="polite"></p>
<div class="sl-trip-actions"><button type="button" class="button primary" data-trip-complete>코스 완료</button><a class="button secondary" href="/plans">내 일정</a></div>
</section>
<dialog id="sl-trip-existing" class="day-dialog" aria-labelledby="sl-trip-existing-title"><header><h2 id="sl-trip-existing-title">이미 진행 중인 코스가 있어요</h2><button type="button" class="icon-button" data-dismiss aria-label="닫기">×</button></header>
<p>진행 중인 코스를 이어서 하거나, 끝내고 새로 출발할 수 있어요.</p><p class="sl-hint" data-existing-title></p>
<div class="editor-bottom"><a class="button primary" data-existing-link href="/plans">이어서 진행하기</a><button class="button secondary" type="button" data-trip-replace>끝내고 새로 출발하기</button></div></dialog>
${jsonScript('sl-course-data', courseClientData(course))}`;
}
