# 세일로 2주 검증용 수정 결과 보고

작업일: 2026-12-04 (Asia/Seoul). 기준 코드: 로컬 `main`(ee01231) 위에 로컬 커밋 11개. **push·배포·운영 DB 변경은 하지 않았다.**

검증 흐름: 이번 주말 행사 보기 → 행사에 묶인 코스 보기 → 날짜 정해 저장 → 카카오톡으로 공유 → 당일 방문 체크 → 다음 날 설문

## 0. 저장소 파악 요약

| 항목 | 내용 |
| --- | --- |
| 프레임워크 | Node 26 + Express 5. 서버가 HTML 뼈대를 만들고(`routes/daylog.js`) 브라우저 모듈이 채운다. React·Next 없음 |
| 배포 | Vercel(Express 프리셋). 빌드 때 `npm run build && npm run test:ci`가 돈다 |
| 데이터 | Supabase Postgres(코스 `courses`, 일정 `scheduled_courses`, 방문 `voyages` 등) + KOPIS·문화포털 실시간 API |
| 인증 | Supabase Auth(Google·이메일). 기존 코스 저장·방문 기록은 로그인 필요 |
| 운영 상태 | 공개 DB 코스 0건(12/4 `/api/daylog/courses` 확인), Phase 7~9 SQL 운영 미적용 |

결정 사항(사용자 선택): 검증용 코스는 **JSON 파일**, 행동 기록은 **Supabase 테이블 1개**(SQL 작성만), 카카오 키는 **아직 없음 → 링크 복사로 대체**, 커밋은 **로컬만**.

## 1. 작업별 완료 여부

테스트: `npm test` **136/136 통과**(기존 114 + 신규 22). 화면 확인은 Chrome(Playwright) 375×667에서 실제로 클릭하며 진행했다. 외부 API(KOPIS·문화포털·Supabase)는 작업 환경에서 막혀 있어, 홈 목록은 코스에 묶인 행사로 확인했다.

| 작업 | 커밋 | 완료 기준 확인 결과 |
| --- | --- | --- |
| 1. 첫 화면 '이번 주말 서울 행사' | 6abb1a8, fa81b56 | ✅ 비로그인 홈 첫 화면에 행사 목록, [전체·성수·연남·망원] 필터 동작(연남·망원 선택 시 0건 안내 + 해당 동네 상시 코스만 남음). title·description·히어로 변경 |
| 2. 검증에 안 쓰는 기능 숨기기 | 24cc404 | ✅ 플래그 끄면 메뉴·링크·버튼이 사라지고 `/community` `/shipyard` `/collection` `/create-course` `/notifications` `/explore` 직접 접속은 홈으로 302. 켜면 200과 메뉴 복귀(자동 테스트) |
| 3. 메뉴 이름 | 65a44a5 | ✅ 데스크톱·모바일 메뉴, 프로필 메뉴, 하단 메뉴, 진행 중 대화상자에 '항해·항로·배' 없음(자동 테스트). 히어로 보조 문구·로고에만 남김 |
| 4. 코스 데이터 구조 | cce7a77 | ✅ `validUntil`이 지난 limited 코스는 목록·행사별 코스 수에서 빠짐(파일에는 남음). 템플릿으로 추가한 코스가 코스 찾기·상세에 반영(자동 테스트) |
| 5. 코스 상세 재구성 | cee0f9e | ✅ 375px에서 요약(하단 157px)·시간표(235px)·지도 상단(249px)이 스크롤 없이 보이고, 하단 버튼은 스크롤 후에도 같은 자리(596px) |
| 6. 날짜 저장·카톡 공유 | c43c3f1 | ✅ 저장 → 날짜(기본 12.5(토)) → 내 일정 표시. 공유 → 링크 복사, 로그아웃 브라우저에서 열림. 서버 HTML에 코스별 og:title·description·image 확인. ⚠️ 실제 카카오 미리보기는 배포 후 확인 필요(아래 7장) |
| 7. 출발·방문 체크 | c43c3f1 | ✅ 출발 → 3곳 체크(사진 1장 포함) → 완료까지 진행, 위치 권한 요청 0회 |
| 8. 행동 기록 | 36cfaef | ✅ 브라우저로 흐름을 한 번 따라가 `event_view → course_view → course_save_dated → course_share_copy → (친구) course_view·shared_link_open → trip_start → stop_check×3 → trip_complete → visit_survey`가 순서대로 기록됨. `npm run funnel -- --file`로 퍼널 표 확인 |
| 9. 다음 날 설문 | 618c520 | ✅ `/plans?now=2026-12-07`에서 질문 카드 표시, [일부만] + 메모 응답이 `visit_survey`로 기록되고 카드가 사라짐 |
| 10. 점검 보고 | 이 문서 6장 | ✅ 코드 수정 없음(단, 1번 카드에 출처 표시를 추가함, fa81b56) |

작업 6과 7은 같은 화면 파일을 함께 바꿔 한 커밋(c43c3f1)으로 묶었다.

## 2. 바뀐 화면

| 화면 | 주소 | 스크린샷 |
| --- | --- | --- |
| 홈(이번 주말 행사) | `/` | [모바일](screenshots/01-home.png) · [동네 필터](screenshots/02-home-filter.png) · [PC](screenshots/11-home-desktop.png) |
| 코스 상세 | `/courses/:slug` | [첫 화면](screenshots/03-course-top.png) · [스크롤](screenshots/04-course-scrolled.png) · [날짜 선택](screenshots/05-date-dialog.png) · [PC](screenshots/10-course-desktop.png) |
| 내 일정(신규) | `/plans` | [목록](screenshots/06-plans.png) · [다음 날 설문](screenshots/08-survey.png) |
| 출발하기(신규) | `/trip/:slug` | [체크리스트](screenshots/07-trip.png) |
| 코스 찾기 | `/discover` | [운영 코스 포함](screenshots/09-discover.png) |
| 메뉴 | 전체 | 홈 · 코스 찾기 · 내 일정 · 내 정보 |

## 3. 기능 플래그

설정 파일 한 곳: `config/sailro.json`의 `flags`. `true` = 보임. 배포 환경에서는 Vercel 환경변수 `SAILRO_FLAGS`로 덮어쓴다(재배포 필요).

```
SAILRO_FLAGS=community:on,shipyard:on      # 일부만 다시 켜기
SAILRO_FLAGS=validationHome:off            # 기존 코스 홈으로 되돌리기
```

| 플래그 | 기본 | 끄면 숨는 것 | 막히는 주소 |
| --- | --- | --- | --- |
| `validationHome` | on | (끄면) 이번 주말 행사 홈 → 기존 코스 홈 | - |
| `community` | off | 다녀온 기록(항해일지·커뮤니티 피드), 탐험가 프로필 | `/community*` `/journals/*` `/explorers/*` `/profile-settings` |
| `shipyard` | off | 나의 배(배 꾸미기) | `/shipyard` |
| `achievements` | off | 업적·보상·탐험 도감 | `/collection` |
| `createCourse` | off | 코스 만들기 | `/create-course` |
| `social` | off | 팔로우·리뷰·평점·알림 | `/notifications` |
| `storyPreview` | off | 배가 장소를 지나가는 미리보기 애니메이션 버튼 | - |
| `eventSearch` | off | 공연·전시 검색(행사 목록으로 통합) | `/explore` |

동작 방식: 서버가 `<body data-off="...">`에 꺼진 기능을 적고, `public/css/sailro.css`가 해당 링크·버튼을 숨긴다. 주소는 `lib/sailro-flags.js`의 `flagGuard`가 홈으로 보낸다. 코드는 지우지 않았다.

## 4. 운영자가 코스를 추가하는 방법

자세한 표는 [`data/courses/README.md`](../../data/courses/README.md).

1. `data/courses/courses.json`에서 예시 코스를 복사해 고치고 `published: true`로 바꾼다(예시 2개는 초안이라 운영에 안 보인다).
2. `npm run courses:check`로 형식을 확인한다. 틀리면 한국어로 어디가 틀렸는지 알려 주고, 배포 빌드도 멈춘다.
3. commit·push → Vercel 재배포(1~2분).
4. 행사에 묶으려면 `eventId`를 홈 목록의 ID와 맞춘다(DB 행사는 `/events/<uuid>`의 uuid 앞에 `db:`).
5. 사진은 `public/assets/courses/`에 **JPG**로 넣는다(카카오 미리보기용). 지금 `/assets/daylog/*.webp`는 **생성 이미지(가상 장소)**라 실제 코스에 쓰면 안 된다.

## 5. 배포 전에 필요한 일

1. **행동 기록 SQL 적용 승인**: `supabase/migrations/20261210_sailro_events.sql`(테이블 1개 + 퍼널 뷰 1개, RLS 켬, 브라우저 키 권한 없음). 되돌리기는 `supabase/rollback/20261210_sailro_events.sql`. 적용 전 배포해도 화면은 정상이고 기록만 남지 않는다(서버 로그에 오류가 찍힘).
2. **카카오 JS 키**: 카카오 디벨로퍼스 → 앱 → 플랫폼 Web에 `https://duck-calender.vercel.app` 등록 → JavaScript 키를 Vercel `DAYLOG_KAKAO_JS_KEY`(또는 `SAILRO_KAKAO_JS_KEY`)에 넣는다. 키가 없으면 링크 복사로 동작한다.
3. **실제 코스 20~30개 입력**(운영자).
4. **개인정보 처리방침 보완**: 익명 행동 기록과 브라우저 저장(내 일정·사진) 내용이 아직 없다(아래 질문 4).
5. push와 Vercel 배포(사용자). 배포 뒤 카카오톡에 코스 링크를 보내 미리보기(제목·시간표 요약·사진)를 확인한다. OG 검사는 카카오 [공유 디버거](https://developers.kakao.com/tool/debugger/sharing)에서 할 수 있다.

## 6. 작업 10 점검 보고(코드 수정 없음)

### 행사 데이터 출처

| 출처 | 연동 상태 | 갱신 | 홈에서 |
| --- | --- | --- | --- |
| DB 게시 행사(관리자 검토) | 운영 중. 12/4~12/6 서울 게시 행사 **4건**(페인터즈, 국악공연 진연, 문화가 흐르는 서울광장, 쿼드 연극) — 모두 중구·종로구 | 관리자가 게시할 때 | 표시 |
| KOPIS 공연 | 실시간 조회. 이번에 서울(시도 11) 조건을 추가 | 요청 시(CDN 10분 캐시) | 표시(주소가 없어 공연장 이름으로만 동네 판별) |
| 문화포털 전시 | 실시간 조회 | 요청 시 | 표시(목록에 주소 없음) |
| TourAPI 축제·마켓 | 미리보기 수집기만(`npm run ingest:tour`), DB 저장 함수 미적용 | 수동 | 관리자가 DB에 등록·게시해야 나옴 |
| 서울 열린데이터광장 문화행사(`culturalEventInfo`) | 키 있음, 11/11 응답 확인. **수집기 없음** | 원천은 매일 1회 | 없음 |
| 스케줄러(cron) | 없음 | - | - |

빠지는 데이터: **플리마켓·길거리 공연은 공개 API가 사실상 없다.** 관리자 직접 등록이 주 경로다. 지금 DB 게시 행사 중 **성수·연남·망원에 해당하는 행사가 0건**이라, 이 동네 필터는 운영자가 행사와 코스를 넣기 전까지 대부분 비어 보인다(빈 화면 안내와 상시 코스는 나온다).

### 이미지 출처

| 위치 | 이미지 | 상태 |
| --- | --- | --- |
| 홈 카드·행사 상세 | KOPIS 포스터(kopis.or.kr 직접 연결) | 재사용 조건 공식 확인 안 됨(Phase 5부터 미해결). 카드에 'KOPIS' 출처 표시 추가 |
| 홈 카드 | 문화포털 전시 썸네일(culture.go.kr) | 위와 같음. '문화포털' 표시 |
| DB 행사 포스터 | TourAPI 수집분은 공공누리 3유형(출처 표시, 변경 금지) | 카드에 수집 출처 이름 표시(`details.source_name`이 있을 때만) |
| 추천 장소(`daylog_spots`) | 장소별 이미지 + 출처·라이선스 필드 | 운영자가 입력할 때 채워야 함 |
| `/assets/daylog/*.webp` | 생성 이미지(가상 장소, Phase 1 문서) | 실제 장소 사진처럼 쓰면 오해 소지. 예시 코스에만 사용 |
| 행사 포스터·외부 SNS 사진을 허락 없이 저장한 곳 | 코드상 저장·복제는 없음(외부 주소를 그대로 표시) | - |

### 위치 정보

- 이번에 만든 화면(홈·코스·내 일정·출발하기·설문)은 위치를 **요청하지 않는다**(브라우저 테스트에서 호출 0회, 자동 테스트로 코드 검사).
- 기존 코드: `public/js/daylog/voyage.js`의 'GPS 현장 인증' 버튼이 `navigator.geolocation.getCurrentPosition`을 한 번 호출하고, 좌표·정확도를 서버 RPC(`daylog_visit_save`)에 보내 장소와의 거리를 계산한다. 좌표는 저장하지 않고 '확인됨' 여부만 남긴다. 이 기능은 이미 **`DAYLOG_VOYAGE_GPS` 환경변수(기본 꺼짐)와 DB 함수 `daylog_voyage_gps_enabled()` 이중 플래그로 꺼져 있다.** 운영 Vercel에 `DAYLOG_VOYAGE_GPS=1`이 없는지만 확인하면 된다.
- 사진은 브라우저에서 캔버스로 다시 그려 저장하므로 EXIF(촬영 위치 포함)가 남지 않는다.

### 하단 약관 링크

`/terms` `/privacy` `/community-policy` `/location` `/report-guide` `/contact` 모두 서버에서 실제 문서를 렌더링한다(200). 다만:

- 모든 문서에 '검토용 초안, 법률 검토 후 확정' 문구가 있다. 법률 검토 전이다.
- 위치 정보 안내는 '항해·도감' 기준으로 쓰여 있다. 검증 기간 화면과 맞지 않는 부분이 있다.
- 문의 이메일은 `DAYLOG_CONTACT_EMAIL` 환경변수에서 읽는다. 로컬 `.env`에는 없다(운영 값 확인 필요).
- 개인정보 처리방침에 익명 행동 기록과 브라우저 저장 내용이 없다.

## 7. 남은 질문과 확인이 필요한 사항

1. **행동 기록 SQL을 운영에 적용할까요?** 5장 1번. 승인하시면 적용 순서(백업 → 적용 → 확인 쿼리)를 따로 드리겠다.
2. **날짜 저장을 로그인 없이 브라우저에 두는 방식**으로 했다. 기기를 바꾸면 내 일정이 안 보인다. 2주 검증에는 마찰이 적은 편이 낫다고 판단했다. 지시서의 '로그인 후 저장 단계로 돌아오기'는 로그인이 필요 없어져서 만들지 않았다. 로그인 저장이 필요하면 말씀해 달라.
3. **홈 행사 범위**: KOPIS 서울 공연을 최대 100건까지 함께 보여준다. 데이트 계획용으로 너무 많으면 DB 게시 행사만 보이도록 줄일 수 있다.
4. ~~개인정보 처리방침 문구~~ → fcf3519: 익명 이용 통계·브라우저 저장·사진 EXIF 삭제 문구를 초안에 추가했다.
5. ~~온보딩 배 이름 단계~~ → fcf3519: shipyard 플래그가 꺼지면 배 이름·디자인을 숨기고 닉네임만 받는다. 버튼은 '시작하기'.
6. ~~방문 기록 화면 문구~~ → fcf3519: 주요 버튼(코스 완료, 코스 끝내기, 다시 진행하기 등)을 바꿨다. 본문 설명에는 일부 남아 있다.
7. ~~/explore.html 직접 접속~~ → fcf3519: vercel.json redirects로 /explore(플래그 확인)로 보낸다.

## 8. 사용자가 직접 해야 하는 원격 작업 (Claude 작업 환경에서는 막힘)

- **GitHub push**: 이 작업 환경에서는 push가 막혀 있다. 맥 터미널에서 `cd ~/Desktop/project/Sailro && git push origin main`. 아직 push하지 않은 사용자 커밋 ee01231(Stabilize SAILro story…)도 함께 올라간다.
- ~~Supabase SQL~~ (2026-12-04 적용 완료): 대시보드 → SQL Editor에 `supabase/migrations/20261210_sailro_events.sql` 내용을 붙여 실행. 확인 쿼리: `select count(*) from public.sailro_events;`(0이면 정상), 배포 후 흐름을 한 번 따라간 뒤 `select * from public.sailro_course_funnel;`
- **Vercel 환경변수**: 카카오 키를 받으면 `DAYLOG_KAKAO_JS_KEY` 추가 후 재배포. `DAYLOG_VOYAGE_GPS`가 없는지 확인.
- **배포 후 확인**: 홈 첫 화면, `/explore` → 홈 이동, 코스 링크를 카카오톡으로 보내 미리보기.
