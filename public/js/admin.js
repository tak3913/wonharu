import { createAuthClient, startOAuth } from './auth-client.js';
import { EVENT_CATEGORIES, createAdminEventsService } from '../../lib/admin-events.js';

const $ = id => document.getElementById(id);
const state = { client: null, service: null, tab: 'events', status: 'all', page: 1, event: null, audit: false };
const formatDate = value => value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '미확인';
const text = (tag, value, className) => { const element = document.createElement(tag); element.textContent = value ?? ''; if (className) element.className = className; return element; };
function message(value, error = false) { $('adminMessage').textContent = value; $('adminMessage').classList.toggle('error', error); }
function safeLink(url) { try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : null; } catch { return null; } }
function showState(view) {
  $('adminLogin').hidden = view !== 'login'; $('adminDenied').hidden = view !== 'denied'; $('adminWorkspace').hidden = view !== 'workspace';
  $('adminSignOut').hidden = view === 'login';
}

let accessRevision = 0;
async function verifyAccess() {
  const revision = ++accessRevision;
  if (!state.service) return;
  const { user, admin } = await state.service.access();
  if (revision !== accessRevision) return;
  $('adminIdentity').textContent = user?.email || '';
  showState(!user ? 'login' : admin ? 'workspace' : 'denied');
  if (!admin) { state.event = null; $('adminEventList').replaceChildren(); $('adminDetail').replaceChildren(); $('adminRuns').replaceChildren(); $('adminActions').replaceChildren(); return; }
  try { await state.service.actions(); state.audit = true; } catch { state.audit = false; }
  if (revision === accessRevision) await loadView();
}

async function loadEvents() {
  const status = state.tab === 'review' ? 'review' : state.status;
  const { rows, total } = await state.service.listEvents(status, state.page);
  $('adminListTitle').textContent = state.tab === 'review' ? '원본 변경 검토' : '수집 공연';
  $('adminStatus').hidden = state.tab === 'review';
  $('adminListSummary').textContent = `${total}건 · ${state.page}페이지`;
  $('adminPageLabel').textContent = String(state.page);
  $('adminPrev').disabled = state.page === 1;
  $('adminNext').disabled = state.page * 20 >= total;
  const list = $('adminEventList'); list.replaceChildren();
  if (!rows.length) { list.append(text('p', state.tab === 'review' ? '검토 대기 중인 원본 변경이 없습니다.' : '해당 공연이 없습니다.', 'admin-empty')); return; }
  for (const row of rows) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'admin-event-row';
    if (state.event?.id === row.id) button.classList.add('selected');
    button.append(text('strong', row.title), text('span', `${row.start_date || '날짜 미확인'} ~ ${row.end_date || '날짜 미확인'}`),
      text('small', `${row.venues?.sigungu_name || row.venues?.name || '장소 미확인'} · ${row.publication_status === 'published' ? '게시 중' : '초안'}${row.event_sources?.some(source => source.needs_review) ? ' · 원본 변경' : ''}`));
    button.addEventListener('click', () => openEvent(row.id)); list.append(button);
  }
}

function fill(form, data) {
  for (const [key, value] of Object.entries(data)) {
    if (form.elements.namedItem(key)) form.elements.namedItem(key).value = value ?? '';
  }
}
function formData(form) { return Object.fromEntries(new FormData(form)); }
function section(title) { const wrapper = document.createElement('section'); wrapper.className = 'admin-detail-section'; wrapper.append(text('h3', title)); return wrapper; }

async function openEvent(id) {
  try {
    message('공연 정보를 불러오는 중입니다.');
    state.event = await state.service.event(id);
    renderDetail(); await loadEvents(); message('');
  } catch (error) { message(error.message, true); }
}

function renderDetail() {
  const event = state.event;
  const root = $('adminDetail'); root.replaceChildren();
  root.append(text('h2', event.title), text('p', `${({ draft: '초안', published: '게시 중', archived: '보관' })[event.publication_status] || event.publication_status} · ${EVENT_CATEGORIES[event.category] || event.category} · ${event.operation_status}`, 'admin-muted'));
  const sourceSection = section('원본 정보');
  const hints = [event.details?.suggested_category && `추천 카테고리: ${EVENT_CATEGORIES[event.details.suggested_category] || event.details.suggested_category}`,
    event.details?.genre && `장르: ${event.details.genre}`, event.details?.source_name && `출처: ${event.details.source_name}`,
    event.details?.image_copyright && `이미지 저작권 구분: ${event.details.image_copyright}`].filter(Boolean);
  if (hints.length) sourceSection.append(text('p', hints.join(' · '), 'admin-muted'));
  if (!event.event_sources?.length) sourceSection.append(text('p', '등록된 출처가 없습니다.', 'admin-muted'));
  for (const source of event.event_sources || []) {
    const row = document.createElement('div'); row.className = 'admin-source';
    row.append(text('strong', `${source.provider} · ${source.external_id}${source.needs_review ? ' · 변경 검토 필요' : ''}`));
    const link = safeLink(source.source_url);
    if (link) { const anchor = text('a', '공식 원본 보기 ↗'); anchor.href = link; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; row.append(anchor); }
    row.append(text('small', `마지막 수집: ${formatDate(source.last_collected_at)}`));
    if (source.needs_review) {
      const original = document.createElement('details'); original.append(text('summary', '원본 변경 내용 비교'));
      const before = text('pre', JSON.stringify(source.last_applied_snapshot, null, 2));
      const after = text('pre', JSON.stringify(source.source_snapshot, null, 2));
      const columns = document.createElement('div'); columns.className = 'admin-compare';
      const left = document.createElement('div'); left.append(text('strong', '마지막 반영'), before);
      const right = document.createElement('div'); right.append(text('strong', '현재 원본'), after);
      columns.append(left, right); original.append(columns); row.append(original);
      const done = text('button', '수정 확인 후 검토 완료'); done.type = 'button'; done.className = 'admin-secondary';
      done.disabled = !state.audit;
      done.title = state.audit ? '' : '승인 기록 SQL 적용 후 사용 가능';
      done.addEventListener('click', async () => act(async () => { await state.service.resolveSource(source.id); await openEvent(event.id); }, '원본 변경 검토를 기록했습니다.'));
      row.append(done);
    }
    sourceSection.append(row);
  }
  root.append(sourceSection);

  const edit = section('공연 정보 수정');
  const form = document.createElement('form'); form.className = 'admin-form admin-edit-form';
  const categoryOptions = Object.entries(EVENT_CATEGORIES).map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  form.innerHTML = '<label>행사명<input name="title" required maxlength="200"></label><label>카테고리<select name="category" required>' + categoryOptions + '</select></label><label>운영 상태<select name="operation_status"><option value="unknown">미확인</option><option value="scheduled">예정</option><option value="changed">변경</option><option value="cancelled">취소</option><option value="completed">완료</option></select></label><label>시작일<input name="start_date" type="date"></label><label>종료일<input name="end_date" type="date"></label><label class="wide">설명<textarea name="description" rows="4"></textarea></label><label>장르<input name="genre"></label><label>공연 형태<select name="performance_form"><option value="unknown">미확인</option><option value="indoor">실내</option><option value="outdoor">야외</option><option value="street">거리</option></select></label><label>출연진<input name="cast"></label><label>가격<input name="price"></label><label>관람 연령<input name="age"></label><label>소요 시간<input name="runtime"></label><label class="wide">공연 시간 안내<input name="schedule_text"></label><label class="wide">포스터 이미지 주소<input name="poster_url" type="url"></label><label class="wide">공식 정보 링크<input name="official_url" type="url"></label><label class="wide">출처(기관·사이트명)<input name="source_name" maxlength="100"></label><button class="primary-button" type="submit">행사 정보 저장</button>';
  fill(form, { ...event, ...event.details });
  form.addEventListener('submit', async e => { e.preventDefault(); const values = formData(form); await act(async () => {
    await state.service.saveEvent(event.id, { ...values, details: values }); await openEvent(event.id);
  }, '행사 정보를 저장했습니다.'); });
  edit.append(form); root.append(edit);

  const venue = event.venues;
  const place = section('공연장·지역·위치 검증');
  if (!venue) place.append(text('p', '연결된 공연장이 없습니다.', 'admin-muted'));
  else {
    place.append(text('p', `현재 지역: ${venue.sido_name || '미확인'} ${venue.sigungu_name || ''} · 지역 ${venue.region_status} · 위치 ${venue.location_status}`, 'admin-muted'));
    const map = text('a', '지도에서 주소 확인 ↗'); map.href = `https://map.naver.com/p/search/${encodeURIComponent(venue.address)}`; map.target = '_blank'; map.rel = 'noopener noreferrer'; map.className = 'admin-map-link'; place.append(map);
    const vform = document.createElement('form'); vform.className = 'admin-form admin-edit-form';
    vform.innerHTML = '<label>공연장명<input name="name" required></label><label class="wide">주소<input name="address" required></label><label>위도<input name="latitude" type="number" step="any"></label><label>경도<input name="longitude" type="number" step="any"></label><label class="wide admin-check"><input name="confirmRegion" type="checkbox"> 주소를 공식 서울·경기·인천 지역 코드와 대조해 지역 확인</label><label class="wide admin-check"><input name="locationChecked" type="checkbox"> 지도에서 주소와 좌표를 직접 확인했습니다</label><label class="wide admin-check"><input name="confirmLocation" type="checkbox"> 위치를 검증 완료로 표시</label><button class="primary-button" type="submit">공연장 정보 저장</button>';
    fill(vform, venue);
    vform.addEventListener('submit', async e => { e.preventDefault(); const values = formData(vform); await act(async () => {
      await state.service.saveVenue(venue.id, venue, { ...values, confirmRegion: Boolean(values.confirmRegion), confirmLocation: Boolean(values.confirmLocation), locationChecked: Boolean(values.locationChecked) });
      await openEvent(event.id);
    }, '공연장 정보를 저장했습니다.'); });
    place.append(vform);
  }
  root.append(place);

  const publication = section('게시 관리');
  publication.append(text('p', state.audit ? '게시·취소 작업은 승인 기록에 자동 저장됩니다.' : '승인 기록 SQL 적용 전에는 게시·취소할 수 없습니다.', 'admin-muted'));
  const publish = text('button', event.publication_status === 'published' ? '게시 취소' : '게시 승인');
  publish.type = 'button'; publish.className = event.publication_status === 'published' ? 'admin-secondary' : 'primary-button';
  // 게시 버튼이 왜 꺼져 있는지 남은 단계를 그대로 보여준다.
  const blockers = event.publication_status === 'published' ? [] : [
    !state.audit && '승인 기록 SQL이 적용되지 않았습니다.',
    !venue && '연결된 장소가 없습니다.',
    event.category === 'unclassified' && '카테고리를 지정해 ‘행사 정보 저장’을 눌러주세요.',
    venue && venue.region_status !== 'verified' && '지역 확인: ‘주소를 공식 지역 코드와 대조해 지역 확인’을 체크하고 ‘공연장 정보 저장’을 눌러주세요.',
    venue && venue.location_status !== 'verified' && '위치 검증: 지도에서 주소·좌표를 확인한 뒤 ‘지도에서 … 직접 확인했습니다’와 ‘위치를 검증 완료로 표시’를 체크하고 ‘공연장 정보 저장’을 눌러주세요.',
  ].filter(Boolean);
  if (!state.audit && event.publication_status === 'published') blockers.push('승인 기록 SQL이 적용되지 않았습니다.');
  publish.disabled = blockers.length > 0;
  if (blockers.length) {
    const list = document.createElement('ul'); list.className = 'admin-blockers';
    list.append(text('li', '게시하려면 남은 단계를 완료하세요.'), ...blockers.map(item => text('li', item)));
    publication.append(list);
  }
  publish.addEventListener('click', async () => act(async () => {
    await state.service.setPublication(event, event.publication_status !== 'published'); await openEvent(event.id);
  }, event.publication_status === 'published' ? '게시를 취소했습니다.' : '공연을 게시했습니다.'));
  publication.append(publish); root.append(publication);
}

async function loadRuns() {
  const { runs, items } = await state.service.runs(); const root = $('adminRuns'); root.replaceChildren();
  if (!runs.length) { root.append(text('p', '수집 이력이 없습니다.', 'admin-empty')); return; }
  for (const run of runs) {
    const block = document.createElement('article'); block.className = 'admin-history-row';
    block.append(text('strong', `${run.provider} · ${run.status} · ${formatDate(run.started_at)}`),
      text('p', `신규 ${run.created_count} · 갱신 ${run.updated_count} · 중복 ${run.duplicate_count} · 제외 ${run.excluded_count} · 실패 ${run.failed_count}`));
    if (run.error_summary) block.append(text('p', run.error_summary, 'admin-error'));
    for (const item of items.filter(item => item.run_id === run.id)) block.append(text('small', `${item.external_id || 'ID 없음'} · ${item.disposition} · ${item.reason_code}`));
    root.append(block);
  }
}

async function loadActions() {
  const root = $('adminActions'); root.replaceChildren();
  if (!state.audit) { root.append(text('p', '승인 기록 SQL을 적용하면 여기에 기록이 표시됩니다.', 'admin-empty')); return; }
  const actions = await state.service.actions();
  if (!actions.length) { root.append(text('p', '아직 승인 기록이 없습니다.', 'admin-empty')); return; }
  for (const action of actions) root.append(text('p', `${formatDate(action.created_at)} · ${action.action} · ${action.event_ref} · ${action.actor_role || '역할 미확인'}`, 'admin-history-row'));
}

async function loadView() {
  $('adminEventsView').hidden = !['events', 'review'].includes(state.tab);
  $('adminRunsView').hidden = state.tab !== 'runs'; $('adminActionsView').hidden = state.tab !== 'actions';
  $('adminCreateView').hidden = state.tab !== 'create';
  for (const button of document.querySelectorAll('[data-admin-tab]')) button.classList.toggle('active', button.dataset.adminTab === state.tab);
  try {
    if (state.tab === 'runs') await loadRuns();
    else if (state.tab === 'actions') await loadActions();
    else if (state.tab === 'create') return;
    else await loadEvents();
  } catch (error) { message(error.message, true); }
}

async function act(task, success) {
  try { message('처리 중입니다.'); await task(); message(success); }
  catch (error) { message(error.message, true); }
}

async function init() {
  try {
    const response = await fetch('/api/auth/config', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || '로그인 설정을 불러오지 못했습니다.');
    state.client = createAuthClient(config);
    state.service = createAdminEventsService(state.client);
    state.client.auth.onAuthStateChange(() => { setTimeout(() => verifyAccess().catch(error => message(error.message, true)), 0); });
    await verifyAccess();
  } catch (error) { showState('login'); message(error.message, true); }
}

$('adminLoginForm').addEventListener('submit', async event => {
  event.preventDefault(); if (!state.client) return;
  await act(async () => {
    const { error } = await state.client.auth.signInWithPassword({ email: $('adminEmail').value.trim(), password: $('adminPassword').value });
    if (error) throw new Error('로그인에 실패했습니다. 이메일과 비밀번호를 확인해주세요.');
    $('adminPassword').value = ''; await verifyAccess();
  }, '로그인 상태를 확인했습니다.');
});
$('adminGoogleLogin').addEventListener('click', async () => {
  if (!state.client) return message('로그인 기능을 불러오지 못했습니다. 잠시 후 페이지를 새로고침해주세요.', true);
  const button = $('adminGoogleLogin'); button.disabled = true;
  try { message('Google 로그인 페이지로 이동 중입니다.'); await startOAuth(state.client, 'google'); }
  catch (error) { button.disabled = false; message(error.message, true); }
});
$('adminSignOut').addEventListener('click', async () => {
  if (!state.client) return;
  await act(async () => {
    const { error } = await state.client.auth.signOut();
    if (error) throw error;
    await verifyAccess();
  }, '로그아웃되었습니다.');
});
$('adminRefresh').addEventListener('click', () => loadView());
$('adminVenueSearch').addEventListener('click', () => act(async () => {
  const venues = await state.service.findVenues($('adminVenueKeyword').value);
  const root = $('adminVenueResults'); root.replaceChildren();
  if (!venues.length) { root.append(text('p', '일치하는 장소가 없습니다. 새 장소를 입력하세요.', 'admin-muted')); return; }
  const none = document.createElement('label'); none.innerHTML = '<input type="radio" name="venue_id" value="" checked> 새 장소 입력'; root.append(none);
  for (const venue of venues) {
    const option = document.createElement('label'); const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'venue_id'; radio.value = venue.id;
    option.append(radio, text('span', `${venue.name} · ${venue.address} · 지역 ${venue.region_status} · 위치 ${venue.location_status}`));
    root.append(option);
  }
}, '장소 검색 결과를 표시했습니다.'));
$('adminCreateForm').addEventListener('submit', async event => {
  event.preventDefault();
  const values = formData($('adminCreateForm'));
  await act(async () => {
    const created = await state.service.createEvent({
      ...values, details: values, venue_id: values.venue_id || null,
      venue: { name: values.venue_name, address: values.venue_address, latitude: values.venue_latitude, longitude: values.venue_longitude },
    });
    $('adminCreateForm').reset(); $('adminVenueResults').replaceChildren();
    state.tab = 'events'; state.status = 'draft'; $('adminStatus').value = 'draft'; state.page = 1;
    await loadView(); await openEvent(created.id);
  }, '초안으로 등록했습니다. 장소의 지역·위치를 검증한 뒤 게시 승인하세요.');
});
for (const button of document.querySelectorAll('[data-admin-tab]')) button.addEventListener('click', () => { state.tab = button.dataset.adminTab; state.page = 1; loadView(); });
$('adminStatus').addEventListener('change', event => { state.status = event.target.value; state.page = 1; loadView(); });
$('adminPrev').addEventListener('click', () => { if (state.page > 1) { state.page--; loadView(); } });
$('adminNext').addEventListener('click', () => { state.page++; loadView(); });
window.addEventListener('pageshow', () => { $('adminGoogleLogin').disabled = false; });
init();
