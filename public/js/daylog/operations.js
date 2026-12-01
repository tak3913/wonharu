import { request } from './api.js';

// DAYLOG operations console. The server and database verify the admin role on every call;
// a non-admin who opens this page only sees the "no permission" state.
const tabs = [
  ['overview', '대시보드'], ['courses', '코스·공식 추천'], ['spots', '추천 장소'], ['users', '사용자'],
  ['journals', '항해일지'], ['comments', '댓글'], ['notices', '공지사항'], ['settings', '설정·저장 공간'], ['actions', '감사 기록'],
];
const regionsOf = ctx => (ctx.options?.regions || []).filter(item => item.type !== 'city');
const categoryNames = { exhibition: '전시회·공연', food: '음식점', cafe: '카페', unique: '이색데이트', shop: '소품샵', walk: '산책 명소' };
const statusNames = { draft: '초안', published: '공개', closed: '폐업·종료', hidden: '숨김', private: '비공개', archived: '보관' };
const bytes = value => value == null ? '확인 불가' : value >= 1048576 ? (value / 1048576).toFixed(1) + ' MiB' : Math.round(value / 1024) + ' KiB';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

export async function operationsView(root, ctx, events, ui) {
  const { begin, headline, safe, day, button, option, noContent } = ui;
  const { panel, message } = begin(root, headline('운영 관리', '관리자 권한은 서버에서 확인합니다. 모든 변경은 감사 기록에 남습니다.'));
  let tab = new URLSearchParams(location.search).get('tab');
  if (!tabs.some(([id]) => id === tab)) tab = 'overview';
  let state = {};
  const signal = events.signal;
  const fail = error => { if (!signal.aborted) message(error.status === 404 ? '관리자 권한이 없거나 대상을 찾을 수 없습니다.' : error.message); };
  const nav = () => `<nav class="editor-actions ops-tabs" aria-label="운영 메뉴">${tabs.map(([id, name]) => button(name, `data-ops-tab="${id}" aria-pressed="${id === tab}"`, id === tab)).join('')}
    <a class="button secondary" href="/community/reports">신고 처리</a></nav>`;
  const table = (heads, rows) => rows.length ? `<div class="ops-table-wrap"><table class="ops-table"><thead><tr>${heads.map(head => `<th scope="col">${head}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>` : noContent('표시할 항목이 없어요.');
  const more = key => state[key + 'Next'] == null ? '' : button('더 보기', `data-ops-more="${key}"`);

  const views = {
    async overview() {
      const data = await request('/admin/overview', { signal });
      const status = data.courses || {};
      const cards = [
        ['가입 사용자', data.users], ['테스트 계정', data.testAccounts], ['이용 제한 중', data.restricted],
        ['공개 코스', status.published || 0], ['공식 추천(공개)', data.official], ['공식 추천 초안', data.officialDrafts],
        ['현재 메인 노출', data.featuredNow], ['공개 항해일지', data.publicJournals], ['처리 대기 신고', data.openReports],
        ['항해 사진', `${data.photos.ready}장 · ${bytes(Number(data.photos.bytes))}`], ['업로드 대기 사진', data.photos.pending],
      ];
      const storage = Object.entries(data.storage || {}).map(([bucket, value]) => `<li>${safe(bucket)}: ${value.files}개 · ${bytes(value.bytes)}</li>`).join('');
      return `<div class="ops-cards">${cards.map(([label, value]) => `<div class="community-panel"><small>${label}</small><strong>${safe(value)}</strong></div>`).join('')}</div>
        <div class="community-two"><section class="community-panel"><h2>저장 공간</h2>${storage ? `<ul>${storage}</ul>` : '<p>파일 없음</p>'}
          <p>사진 한도: 사용자당 ${safe(data.settings.voyage_photo_count)}장 · ${bytes(Number(data.settings.voyage_photo_bytes))}</p></section>
        <section class="community-panel"><h2>행사 수집 최근 실행</h2>${data.ingestion.length ? `<ul>${data.ingestion.map(run => `<li>${safe(run.provider)} · ${safe(run.status)} · ${safe(day(run.startedAt))}${run.error ? ' · ' + safe(run.error) : ''}</li>`).join('')}</ul>` : '<p>실행 기록이 없어요. 수집은 로컬 CLI(npm run ingest:kopis, ingest:tour)로 실행합니다.</p>'}
          <p>운영 오류: Vercel 대시보드의 Runtime Logs와 Supabase 로그에서 확인합니다.</p></section></div>
        <section class="community-panel"><h2>최근 관리자 작업</h2>${data.recentActions.length ? `<ul>${data.recentActions.map(item => `<li>${safe(item.action)} · ${safe(item.target)} · ${safe(day(item.at))}</li>`).join('')}</ul>` : '<p>아직 없어요.</p>'}</section>`;
    },
    async courses(append) {
      const filter = state.courseFilter || 'public';
      const result = await request(`/admin/courses?filter=${filter}&offset=${append ? state.coursesNext : 0}`, { signal });
      state.courses = append ? [...state.courses, ...result.items] : result.items; state.coursesNext = result.next;
      return `<div class="editor-actions"><label>보기<select data-course-filter>${option('public', '공개 코스', filter)}${option('official', '공식 추천', filter)}${option('all', '전체(보관 제외)', filter)}</select></label>
        <a class="button secondary" href="/create-course?new=1">공식 코스 새로 만들기</a></div>
        <p class="inline-note">공식 추천은 확인 날짜와 출처가 있어야 저장됩니다. 메인 노출은 공식 추천만 가능하며 화면에 “운영자 추천”으로 표시됩니다.</p>
        ${state.courses.length ? state.courses.map(item => `<form class="community-panel ops-course" data-course="${item.id}">
          <h3><a href="/courses/${encodeURIComponent(item.slug)}">${safe(item.title)}</a> <small>${safe(statusNames[item.status] || item.status)} · ${safe(item.author)}${item.testAuthor ? ' · 테스트 계정' : ''} · 좋아요 ${item.likes} · 완주 ${item.completions}</small></h3>
          <div class="ops-grid"><label><input type="checkbox" name="official" ${item.official ? 'checked' : ''}> 공식 추천</label>
          <label><input type="checkbox" name="featured" ${item.featured ? 'checked' : ''}> 메인 노출</label>
          <label>우선순위<input type="number" name="priority" min="0" max="100" value="${item.priority}"></label>
          <label>노출 시작<input type="date" name="startsOn" value="${safe(item.startsOn || '')}"></label>
          <label>노출 종료<input type="date" name="endsOn" value="${safe(item.endsOn || '')}"></label>
          <label>정보 확인일<input type="date" name="checkedOn" value="${safe(item.checkedOn || '')}"></label></div>
          <label>확인 출처(영업 시간·비용·예약 여부의 근거)<textarea name="sources" rows="2" maxlength="2000">${safe(item.sources)}</textarea></label>
          <div class="editor-actions"><button class="button primary" type="submit">추천 설정 저장</button>${item.status === 'published' ? button('공개 중단', `data-hide-course="${item.id}"`) : ''}</div></form>`).join('') : noContent('코스가 없어요.')}${more('courses')}`;
    },
    async spots(append) {
      const result = await request(`/admin/spots?offset=${append ? state.spotsNext : 0}`, { signal });
      state.spots = append ? [...state.spots, ...result.items] : result.items; state.spotsNext = result.next;
      const regions = regionsOf(ctx);
      const form = (spot = {}) => `<form class="community-panel ops-spot" data-spot="${spot.id || ''}">
        <h3>${spot.id ? safe(spot.name) : '새 추천 장소'}</h3>
        <div class="ops-grid"><label>이름<input name="name" required maxlength="120" value="${safe(spot.name || '')}"></label>
        <label>지역<select name="region">${regions.map(item => option(item.id, item.name, spot.region_id || 'seongsu')).join('')}</select></label>
        <label>분류<select name="category">${Object.entries(categoryNames).map(([value, name]) => option(value, name, spot.category || 'walk')).join('')}</select></label>
        <label>상태<select name="status">${['draft', 'published', 'closed', 'hidden'].map(value => option(value, statusNames[value], spot.status || 'draft')).join('')}</select></label>
        <label>주소<input name="address" required maxlength="250" value="${safe(spot.address || '')}"></label>
        <label>위도<input name="latitude" inputmode="decimal" value="${safe(spot.latitude ?? '')}"></label>
        <label>경도<input name="longitude" inputmode="decimal" value="${safe(spot.longitude ?? '')}"></label>
        <label>출처<select name="source">${['manual', 'tourapi', 'official_site', 'seoul_open_data', 'kopis'].map(value => option(value, value, spot.source || 'manual')).join('')}</select></label>
        <label>출처 링크(https)<input name="sourceUrl" maxlength="500" value="${safe(spot.source_url || '')}"></label>
        <label>확인일<input type="date" name="verifiedOn" required value="${safe(spot.verified_on || today())}"></label>
        <label>종료일(행사)<input type="date" name="endsOn" value="${safe(spot.ends_on || '')}"></label>
        <label>우선순위<input type="number" name="priority" min="0" max="100" value="${safe(spot.priority ?? 0)}"></label>
        <label>이미지 URL(https)<input name="image" maxlength="500" value="${safe(spot.image_url || '')}"></label>
        <label>이미지 권리<select name="imageLicense">${[['', '이미지 없음'], ['KOGL-1', '공공누리 1유형'], ['own', '직접 촬영'], ['permission', '사용 허락']].map(([value, name]) => option(value, name, spot.image_license || '')).join('')}</select></label>
        <label>이미지 출처 표기<input name="imageCredit" maxlength="160" value="${safe(spot.image_credit || '')}"></label></div>
        <label>소개<textarea name="summary" rows="2" maxlength="300">${safe(spot.summary || '')}</textarea></label>
        <p class="inline-note">카카오·네이버·구글 장소 API의 결과는 저장 조건 때문에 이곳에 옮겨 적지 않습니다. 공공데이터, 공식 홈페이지, 직접 확인한 정보만 입력하세요.</p>
        <button class="button primary" type="submit">장소 저장</button></form>`;
      return form() + (state.spots.length ? state.spots.map(form).join('') : noContent('등록된 장소가 없어요.')) + more('spots');
    },
    async users(append) {
      const query = state.userQuery || '';
      const result = await request(`/admin/users?q=${encodeURIComponent(query)}&offset=${append ? state.usersNext : 0}`, { signal });
      state.users = append ? [...state.users, ...result.items] : result.items; state.usersNext = result.next;
      return `<form class="editor-actions" data-user-search><label>닉네임 또는 이메일<input name="q" maxlength="80" value="${safe(query)}"></label><button class="button secondary" type="submit">검색</button></form>
        ${table(['사용자', '가입', '활동', '테스트 계정', '이용 제한'], state.users.map(user => `<tr><td>${safe(user.nickname || '프로필 없음')}<br><small>${safe(user.email || '')}${user.admin ? ' · 관리자' : ''}</small></td>
          <td>${safe(day(user.createdAt))}</td><td>코스 ${user.courses} · 공개 일지 ${user.journals}</td>
          <td><label><input type="checkbox" data-user-test="${user.id}" ${user.testAccount ? 'checked' : ''}> 목록 제외</label></td>
          <td>${user.restrictedUntil ? `${safe(day(user.restrictedUntil))}까지<br><small>${safe(user.reason)}</small> ${button('해제', `data-user-release="${user.id}"`)}` : button('7일 제한', `data-user-restrict="${user.id}"`)}</td></tr>`))}${more('users')}`;
    },
    async journals(append) {
      const result = await request(`/admin/journals?offset=${append ? state.journalsNext : 0}`, { signal });
      state.journals = append ? [...state.journals, ...result.items] : result.items; state.journalsNext = result.next;
      return table(['항해일지', '작성자', '댓글·신고', '조치'], state.journals.map(item => `<tr><td><a href="/journals/${item.id}">${safe(item.title)}</a><br><small>${safe(day(item.publishedAt))}</small></td>
        <td>${safe(item.author)}${item.testAuthor ? ' · 테스트' : ''}</td><td>댓글 ${item.comments} · 신고 ${item.reports}</td><td>${button('비공개 처리', `data-hide-journal="${item.id}"`)}</td></tr>`)) + more('journals');
    },
    async comments(append) {
      const result = await request(`/admin/comments?offset=${append ? state.commentsNext : 0}`, { signal });
      state.comments = append ? [...state.comments, ...result.items] : result.items; state.commentsNext = result.next;
      return table(['댓글', '작성자', '신고', '조치'], state.comments.map(item => `<tr><td>${safe(item.body)}<br><a class="text-link" href="/journals/${item.journal}#journal-social">항해일지</a></td>
        <td>${safe(item.author)}</td><td>${item.reports}</td><td>${button('삭제', `data-delete-comment="${item.id}"`)}</td></tr>`)) + more('comments');
    },
    async notices() {
      const { items } = await request('/admin/notices', { signal });
      const form = (notice = {}) => `<form class="community-panel" data-notice="${notice.id || ''}"><h3>${notice.id ? safe(notice.title) : '새 공지'}</h3>
        <label>제목<input name="title" required maxlength="120" value="${safe(notice.title || '')}"></label>
        <label>내용<textarea name="body" required rows="4" maxlength="4000">${safe(notice.body || '')}</textarea></label>
        <div class="ops-grid"><label>게시 시작<input type="date" name="startsOn" value="${safe(notice.starts_on || '')}"></label>
        <label>게시 종료<input type="date" name="endsOn" value="${safe(notice.ends_on || '')}"></label>
        <label><input type="checkbox" name="published" ${notice.published ? 'checked' : ''}> 게시</label></div>
        <button class="button primary" type="submit">공지 저장</button></form>`;
      return form() + items.map(form).join('');
    },
    async settings() {
      const [data, orphans] = await Promise.all([request('/admin/overview', { signal }), request('/admin/storage/orphans', { signal })]);
      state.orphans = orphans.items;
      return `<section class="community-panel"><h2>사진 한도</h2><p class="inline-note">기본값은 사용자당 100장, 100 MiB입니다. 변경은 감사 기록에 남습니다.</p>
        <form class="editor-actions" data-setting="voyage_photo_count"><label>사용자당 사진 수<input type="number" name="value" min="10" max="1000" value="${safe(data.settings.voyage_photo_count)}"></label><button class="button secondary" type="submit">저장</button></form>
        <form class="editor-actions" data-setting="voyage_photo_bytes"><label>사용자당 용량(MiB)<input type="number" name="value" min="10" max="1024" value="${Math.round(data.settings.voyage_photo_bytes / 1048576)}"></label><button class="button secondary" type="submit">저장</button></form></section>
        <section class="community-panel"><h2>미사용 파일 정리</h2><p>7일 이상 지났고 어떤 코스·항해·프로필에서도 참조하지 않는 파일만 표시합니다. 하루 이상 지난 업로드 대기 기록도 함께 정리합니다.
          Storage에는 휴지통이 없으므로 삭제 전 필요한 파일을 Supabase 대시보드에서 내려받아 보관하세요.</p>
          ${table(['버킷', '경로', '크기'], state.orphans.map(item => `<tr><td>${safe(item.bucket)}</td><td><code>${safe(item.path)}</code></td><td>${bytes(item.bytes)}</td></tr>`))}
          ${state.orphans.length ? button(`${state.orphans.length}개 파일 삭제`, 'data-cleanup') : ''}</section>`;
    },
    async actions(append) {
      const result = await request(`/admin/actions?offset=${append ? state.actionsNext : 0}`, { signal });
      state.actions = append ? [...state.actions, ...result.items] : result.items; state.actionsNext = result.next;
      return table(['시각', '관리자', '작업', '대상', '내용'], state.actions.map(item => `<tr><td>${safe(new Date(item.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }))}</td>
        <td>${safe(item.admin)}</td><td>${safe(item.action)}</td><td>${safe(item.target)}<br><small>${safe(item.targetId || '')}</small></td><td><code>${safe(JSON.stringify(item.detail))}</code></td></tr>`)) + more('actions');
    },
  };

  const render = async append => {
    try {
      const body = await views[tab](append);
      if (!ctx.isCurrent() || signal.aborted) return;
      panel.innerHTML = nav() + `<div class="ops-body" data-ops-view="${tab}">${body}</div>`;
    } catch (error) {
      if (signal.aborted) return;
      panel.innerHTML = nav() + noContent(error.status === 404 ? '관리자 권한이 필요합니다.' : error.message);
    }
  };
  const ask = text => { const value = window.prompt(text); return value && value.trim() ? value.trim().slice(0, 300) : null; };
  const run = async (control, work, done) => {
    if (control) control.disabled = true;
    try { await work(); message(done); await render(); }
    catch (error) { fail(error); }
    finally { if (control?.isConnected) control.disabled = false; }
  };
  const form = target => Object.fromEntries(new FormData(target));

  panel.addEventListener('click', event => {
    const target = event.target.closest('button,a');
    if (!target) return;
    const data = target.dataset;
    if (data.opsTab) { tab = data.opsTab; state = {}; history.replaceState(null, '', '/operations?tab=' + tab); void render(); return; }
    if (data.opsMore) { void render(true); return; }
    if (data.hideCourse) { const why = ask('공개 중단 사유'); if (why) void run(target, () => request(`/admin/courses/${data.hideCourse}/hide`, { method: 'PUT', body: { reason: why }, signal }), '코스를 비공개로 전환했습니다.'); }
    if (data.hideJournal) { const why = ask('비공개 처리 사유'); if (why) void run(target, () => request(`/admin/journals/${data.hideJournal}/hide`, { method: 'PUT', body: { reason: why }, signal }), '항해일지를 비공개로 전환했습니다.'); }
    if (data.deleteComment) { const why = ask('삭제 사유'); if (why) void run(target, () => request(`/admin/comments/${data.deleteComment}`, { method: 'DELETE', body: { reason: why }, signal }), '댓글을 삭제했습니다.'); }
    if (data.userRestrict) {
      const why = ask('이용 제한 사유');
      if (why) void run(target, () => request(`/admin/users/${data.userRestrict}/flag`, { method: 'PUT', signal,
        body: { test: state.users.find(user => user.id === data.userRestrict).testAccount, until: new Date(Date.now() + 7 * 86400000).toISOString(), reason: why } }), '7일 이용 제한을 적용했습니다.');
    }
    if (data.userRelease) void run(target, () => request(`/admin/users/${data.userRelease}/flag`, { method: 'PUT', signal,
      body: { test: state.users.find(user => user.id === data.userRelease).testAccount, until: null, reason: '' } }), '이용 제한을 해제했습니다.');
    if (data.cleanup && window.confirm(`${state.orphans.length}개 파일을 영구 삭제합니다. 되돌릴 수 없습니다. 계속할까요?`))
      void run(target, () => request('/admin/storage/cleanup', { method: 'POST', body: { confirmCount: state.orphans.length }, signal }), '미사용 파일을 정리했습니다.');
  }, { signal });
  panel.addEventListener('change', event => {
    const target = event.target;
    if (target.matches('[data-course-filter]')) { state.courseFilter = target.value; void render(); }
    if (target.dataset.userTest) {
      const user = state.users.find(item => item.id === target.dataset.userTest);
      void run(target, () => request(`/admin/users/${user.id}/flag`, { method: 'PUT', signal,
        body: { test: target.checked, until: user.restrictedUntil, reason: user.reason } }), target.checked ? '테스트 계정으로 지정했습니다.' : '테스트 계정 지정을 해제했습니다.');
    }
  }, { signal });
  panel.addEventListener('submit', event => {
    const target = event.target;
    event.preventDefault();
    const values = form(target);
    if (target.matches('[data-user-search]')) { state.userQuery = values.q; void render(); return; }
    if (target.dataset.course !== undefined) {
      const body = { official: target.elements.official.checked, featured: target.elements.featured.checked, priority: Number(values.priority) || 0,
        startsOn: values.startsOn, endsOn: values.endsOn, checkedOn: values.checkedOn, sources: values.sources };
      void run(event.submitter, () => request('/admin/courses/' + target.dataset.course, { method: 'PUT', body, signal }), '추천 설정을 저장했습니다.');
    }
    if (target.dataset.spot !== undefined) {
      const id = target.dataset.spot || crypto.randomUUID();
      void run(event.submitter, () => request('/admin/spots/' + id, { method: 'PUT', body: { ...values, priority: Number(values.priority) || 0 }, signal }), '장소를 저장했습니다.');
    }
    if (target.dataset.notice !== undefined) {
      const id = target.dataset.notice || crypto.randomUUID();
      void run(event.submitter, () => request('/admin/notices/' + id, { method: 'PUT', body: { ...values, published: target.elements.published.checked }, signal }), '공지를 저장했습니다.');
    }
    if (target.dataset.setting) {
      const value = Number(values.value) * (target.dataset.setting === 'voyage_photo_bytes' ? 1048576 : 1);
      void run(event.submitter, () => request('/admin/settings/' + target.dataset.setting, { method: 'PUT', body: { value }, signal }), '설정을 저장했습니다.');
    }
  }, { signal });
  await render();
}
