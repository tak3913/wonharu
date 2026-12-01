# DAYLOG Phase 2 검증 보고서

## Phase 1 확인 결과

| 영역 | 확인 결과 |
| --- | --- |
| 구조와 브랜드 | Express가 페이지와 API를 제공하고 브라우저가 UI를 렌더링한다. 기존 로고, 돛단배, 팔레트 및 홈·탐험·상세 화면 구성을 유지했다. |
| 코스 화면 | 홈·탐험·상세는 샘플 코스를 사용했다. 코스 제작 화면은 진입 화면만 제공했다. 좋아요와 저장은 브라우저에 기록했다. |
| 인증과 달력 | 기존 Supabase 이메일·OAuth 인증과 계정별 브라우저 달력을 확인했다. 코스 일정은 기존 행사 일정과 함께 표시된다. |
| Supabase와 행사 | 설정된 Supabase에서 게시 행사 23건을 조회했다. 서울 행사 API는 13건을 반환했고 좌표 응답을 확인했다. 공개 PostgREST API는 `courses`와 `regions`에 `PGRST205`를, Phase 2 공개 조회 함수에 `PGRST202`를 반환했다. 운영 스키마 적용 여부는 관리 콘솔에서 최종 확인이 필요하다. |
| 지도 | Phase 1 지도는 방문 순서 개념도를 그렸다. |
| 테스트 | 작업 전 기존 테스트 93개를 통과했다. |

## Phase 2 변경 사항

- **코스 만들기**에서 기본 정보, 목적지 및 일정, 미리보기 및 공개를 차례로 편집할 수 있다. 서울 전체, 자치구, 상권을 선택하고 목적지를 직접 등록하거나 공개 행사에서 추가할 수 있다.
- 목적지는 2곳부터 12곳까지 공개할 수 있다. 데스크톱에서 끌어서 이동하고 키보드와 터치에서 위·아래 버튼으로 재정렬한다. 순서를 바꾸면 항로 번호도 갱신된다.
- 브라우저는 JPG, PNG, WebP를 최대 1,600px, 2MiB의 WebP로 다시 인코딩한다. EXIF와 XMP를 저장하지 않는다. 대표 사진 한 장, 추가 사진 6장, 장소별 사진 3장을 사용할 수 있다.
- 자동 저장에는 계정별 브라우저 복구본과 서버 초안이 있다. 서버는 리비전이 일치할 때 저장한다. 충돌이 나면 편집기에서 복구할 버전을 선택한다.
- 미리보기와 공개 상세는 같은 렌더러를 사용한다. 편집 중인 초안은 기존 공개본에 반영되기 전까지 소유자만 볼 수 있다. 공개 URL에는 Open Graph 제목, 설명과 대표 이미지가 포함된다.
- 홈과 탐험은 공개 코스를 조회한다. 제목, 소개, 장소, 태그 등을 검색하고 좋아요 및 저장 합계로 인기를 정렬한다. 좋아요, 저장, 일정의 중복은 DB에서 방지한다.
- 마이로그에서 만든 코스, 저장한 코스, 초안과 예정된 항해를 볼 수 있다. 비공개 전환과 다시 공개를 지원한다. 삭제 흐름은 보관으로 구현했다. 보관한 코스는 공개 목록과 상세에서 사라진다.
- 코스 일정은 등록 시점의 제목, 소요 시간과 코스 리비전을 보존한다. 기존 달력에서 코스 일정과 공연·전시 일정을 함께 보고 관리할 수 있다.

## 스크린샷

Chrome에서 격리 테스트 계정으로 촬영했다. 지도 경로가 표시된 화면은 OSRM 응답을 테스트 데이터로 재현한 것이다.

| 화면 | PC 1440px | 모바일 390px |
| --- | --- | --- |
| 코스 제작 기본 정보 | [기본 정보](screenshots/desktop-course-editor.png) | |
| 목적지 편집과 항로 | [목적지 편집 및 항로](screenshots/desktop-stops-and-route.png) | [모바일 편집 및 항로](screenshots/mobile-stops-and-route.png) |
| 미리보기 | [공개 전 미리보기](screenshots/desktop-preview.png) | |
| 공개 코스 상세 | [공개 상세](screenshots/desktop-published-course.png) | [모바일 공개 상세](screenshots/mobile-published-course.png) |
| 마이로그 | [마이로그](screenshots/desktop-my-log.png) | [모바일 마이로그](screenshots/mobile-my-log.png) |

## DB와 Storage

[기존 코스 SQL](../../supabase/migrations/20261201_daylog_courses.sql)과 [제작·공개 SQL](../../supabase/migrations/20261202_daylog_authoring.sql)을 격리 PostgreSQL에서 순서대로 적용했다. 기존 코스, 지역, 테마, 장소, 반응 테이블을 재사용한다. 이미지, 버전과 코스 일정 테이블을 추가했다. 운영에는 두 SQL을 실행하지 않았다.

`daylog-course-images`는 전용 비공개 버킷이다. 작성자는 자신의 계정 경로에 파일을 추가하고 읽을 수 있다. 현재 초안이나 상세에서 참조하는 사진은 Storage에서 바로 삭제할 수 없다. 서버는 파일의 코스가 공개 상태인지 확인한 후 익명 요청에 사진을 제공한다. 비공개 전환과 보관 이후의 사진 요청은 거부한다. 공개 이미지 URL에는 코스와 사진 ID가 포함된다. 작성자 계정 ID와 서비스 역할 키는 공개 응답에 포함되지 않는다.

`course_versions`는 공개할 때마다 장소 순서, 장소 정보와 방문 설정을 스냅샷으로 기록한다. Phase 3에서 항해 시작 시 해당 버전을 참조할 수 있다. 사용자가 삭제한 과거 사진의 파일 보존은 별도 설계가 필요하다.

## 실제 연동과 테스트 데이터

| 영역 | 상태 |
| --- | --- |
| Supabase Auth와 행사 | 기존 Auth SDK와 공개 행사 API를 사용한다. 이번 작업에서 운영 행사 조회를 확인했다. 로그인 E2E는 격리 계정으로 실행했다. |
| 코스, 반응과 일정 | PostgreSQL에서 실제 SQL과 권한을 검증했다. Chrome E2E는 격리 PostgreSQL과 테스트용 Supabase HTTP·Storage 응답을 사용한다. |
| 운영 샘플 차단 | 기존 샘플 코스는 비운영 환경에서 `DAYLOG_DEMO=1`로 실행할 수 있다. 운영에서는 샘플 코스를 제공하지 않는다. |
| 장소 및 항로 | 전용 Nominatim, 도보 OSRM 및 HTTPS XYZ 지도 타일 설정을 지원한다. 이 환경에는 연결 주소가 없다. 설정이 없으면 목적지를 직접 입력하거나 공개 행사에서 고를 수 있다. 좌표가 있으면 직선 항로를 표시한다. 경로 응답을 받지 못하면 체류 시간만 합산한다. |
| 출처 | OSM 기반 검색과 지도에는 출처를 표시한다. 배포 시 전용 검색 인스턴스와 지도 타일 제공자의 보관·표시 조건을 확인한다. [Nominatim 검색](https://nominatim.org/release-docs/latest/api/Search/) · [OSM 타일 정책](https://operations.osmfoundation.org/policies/tiles/) · [OSRM Route API](https://project-osrm.org/docs/v26.5.0/http) |

## 운영 설정

1. 승인 후 Supabase에서 `public.courses`와 마이그레이션 이력을 확인한다. Phase 1 코스 SQL이 미적용이면 먼저 적용한다. 이어 Phase 2 SQL을 적용한다.
2. 웹 서버에 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`을 설정한다. 공개 코스 이미지 경로가 반환되는지 확인한다.
3. 지도 공급자 연결 시 `DAYLOG_NOMINATIM_URL`, `DAYLOG_OSRM_URL`, `DAYLOG_MAP_TILE_URL`을 지정한다. OSRM 인스턴스는 도보 데이터로 구성한다. [환경변수 예시](../../.env.example)
4. 배포 후 두 테스트 계정으로 운영 Auth, Storage, 공개·비공개 전환과 일정 노출을 확인한다.

## 검증 결과

- `npm test` 94개 통과. 기존 인증, 달력, 공연·행사, SEO 및 배포 회귀 테스트를 포함한다.
- 빌드와 수정한 JavaScript의 문법 검사를 통과했다.
- Chrome에서 작성자와 방문자의 전체 흐름을 통과했다. 업로드 재시도, 서버 저장 실패 후 새로고침 복구, 오프라인 저장 및 재시도, 좋아요 오류 후 상태 복구를 확인했다.
- SQL과 Chrome에서 비로그인 공개 상세, 타 계정의 초안·이미지 접근 거부, 중복 반응·일정 방지, 비공개 전환, 재공개 및 보관을 확인했다.
- 1920, 1440, 1280, 1024, 430, 390, 375px에서 가로 넘침을 검사했다. 390px에서 지도 접기와 위·아래 순서 변경도 확인했다.

## 재현 명령

```sh
npm run build
npm test
node scripts/verify-daylog-phase2.js
```

Chrome E2E에는 로컬 HTTP 포트와 Google Chrome이 필요하다. 기본 경로와 다르면 `CHROME_PATH`를 지정한다. 캡처 저장 경로는 `DAYLOG_SCREENSHOTS`로 지정할 수 있다. Node.js 프로젝트이며 수정한 JavaScript는 `node --check`로 확인한다.

## 변경 파일

| 영역 | 파일 |
| --- | --- |
| DB | `supabase/migrations/20261202_daylog_authoring.sql` |
| Express와 행사 | `routes/daylog.js`, `routes/daylog-api.js`, `lib/daylog-places.js`, `lib/public-events.js` |
| DAYLOG UI | `public/css/daylog.css`, `public/js/daylog/api.js`, `public/js/daylog/app.js`, `public/js/daylog/config.js`, `public/js/daylog/editor.js`, `public/js/daylog/map.js` |
| 로그인과 달력 | `public/js/auth.js`, `public/js/auth.bundle.js`, `public/js/app.js` |
| 검증 | `test/daylog.test.js`, `test/daylog-authoring.test.js`, `scripts/daylog-test-database.js`, `scripts/verify-daylog-phase2.js` |
| 설정과 보고 | `.env.example`, `docs/daylog-phase2/README.md`, `docs/daylog-phase2/screenshots/` |

Phase 3 개발은 공개 버전 스냅샷을 바탕으로 시작할 수 있다. 운영 출시에는 SQL 적용과 실제 Supabase 두 계정 검증이 남아 있다.
