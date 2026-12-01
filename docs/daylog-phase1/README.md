# DAYLOG Phase 1

## 화면과 데이터

| 경로 | 화면 |
| --- | --- |
| `/` | 서울 지역 검색, 테마 필터, 대표·인기·신규 코스, 장소와 공개 행사 추천 |
| `/discover` | 지역, 테마, 시간, 장소 수 필터와 인기순·최신순·탐험 완료순 정렬 |
| `/courses/:slug` | 사진 갤러리, 방문 장소, 항로 미리보기, 좋아요, 저장, 일정 추가 |
| `/my-log` | 현재 브라우저에 저장한 코스 |
| `/calendar` | 기존 월별 달력과 날짜별 일정 관리 |
| `/explore`, `/events` | 기존 공연·전시 검색과 게시된 공개 행사 |
| `/create-course` | 코스 만들기 준비 상태 |

`GET /api/daylog/courses`는 서울 25개 자치구와 초기 상권 14곳, 여섯 테마의 샘플 코스 8개를 제공한다. 코스·장소·시간·좋아요 및 탐험 완료 집계는 개발용 예시다. 사진은 생성 이미지다. 화면에는 샘플 여부를 표시한다. 확인된 주소와 이동 거리가 없는 곳은 미등록 또는 미확인으로 표시한다.

홈의 공개 행사 영역은 기존 `/api/events`를 자치구 단위로 조회한다. 예를 들어 성수 선택 시 성동구 게시 행사로 표기한다. 기존 행사 목록, 상세 링크, 수집 작업, 관리자 기능, Supabase Auth는 기존 구성으로 동작한다.

새 코스의 좋아요와 저장은 브라우저에 보관한다. 일정은 기존 달력의 계정별 저장 형식으로 같은 날짜의 공연·전시와 함께 보관한다. 게스트와 로그인 계정에는 각각 별도의 브라우저 기록이 있다.

## 디자인과 스크린샷

첨부에 텍스트 요구사항이 들어 있었다. 작업에 사용할 수 있었던 디자인 기준은 명시된 오션 블루 팔레트, 돛단배, 점선 항로, 나침반, 별, 사진 중심 코스 카드와 상세 레이아웃이었다. 레퍼런스 이미지 3장의 실물 비교는 남아 있다.

| 환경 | 스크린샷 |
| --- | --- |
| PC 1440px | [홈](screenshots/desktop-home.png), [홈 코스 카드](screenshots/desktop-home-courses.png), [탐험](screenshots/desktop-explore.png), [코스 상세](screenshots/desktop-course.png) |
| 모바일 390px | [홈](screenshots/mobile-home.png), [탐험](screenshots/mobile-explore.png), [코스 상세](screenshots/mobile-course.png), [항로와 일정](screenshots/mobile-course-route.png) |

가로형 밝은 배경 로고는 `logo-horizontal.svg`, 어두운 배경 로고는 `logo-dark.svg`다. 세로형 로고는 `logo-vertical.svg`, 독립 심볼과 개인 배는 `sailboat.svg`와 `default-boat.svg`다. 배의 깃발, 돛, 선체를 별도 SVG 그룹으로 구성했다.

`departure.svg`는 출항, `destination.svg`는 목적지, `visited.svg`는 방문 완료, `compass.svg`는 나침반, `stamp.svg`는 완료 스탬프다. `wave-pattern.svg`, `dotted-route.svg`, `photo-fallback.svg`와 `public/favicon.svg`도 추가하거나 갱신했다. 브라우저 호환 형식은 `favicon.ico`와 `apple-touch-icon.png`다.

ImageGen 내장 도구로 서울을 떠올리게 하는 가상 장소의 사진을 만들었다. 한 이미지에 생성한 여섯 장면을 `public/assets/daylog`에 독립 WebP 파일로 저장했다. 대표 공유 이미지는 `og-image.jpg`다.

<details>
<summary>사진 생성 프롬프트</summary>

A single production website photo atlas arranged as a perfectly aligned grid of 2 columns by 3 rows with no gutters, each tile exactly same size, landscape tiles. Six believable editorial travel photographs of Seoul-inspired fictional locations, no legible text or logos, no captions, no borders. Top left: beautiful sunny Seongsu brick warehouse courtyard converted to a Korean cafe, greenery and red brick warmly contrasting with a clear blue sky, shot from passage looking into open court. Top right: a quiet traditional Korean hanok alley in Ikseon with wooden restaurant windows and tiled roofs. Middle left: contemporary art gallery with cool blue light installation and polished floors. Middle right: Han river park and vivid green lawn with distant Seoul skyline on a bright breezy day. Bottom left: narrow Yeonnam neighborhood shopping street with vivid indie stores and soft afternoon sun. Bottom right: lush Seoul forest path in spring, green trees and golden sunlight. Sophisticated realistic magazine photography, crisp, bright, naturally colored. Keep each photo's composition independent.

</details>

## 지도 어댑터

`renderMap(course, provider)`는 제공자의 `render(course)`를 호출한다. 현재 제공자는 방문 순서만 그린다. 상세 지도 아래에 실제 지도 미연동 상태를 표시하며, 이동 거리에는 확인된 값이 들어갈 자리를 마련했다.

카카오 지도 Web API는 브라우저 지도, 마커와 폴리라인을 지원한다. NAVER Maps는 브라우저 지도, 마커, 지오코딩과 자동차 경로 API를 제공한다. 둘 중 하나를 연결할 때 방문 장소의 검증된 좌표와 실제 도보 경로의 출처를 먼저 확인해야 한다. [카카오 지도 Web API](https://apis.map.kakao.com/web/documentation/) · [NAVER Maps 개요](https://guide.ncloud-docs.com/docs/en/maps-overview) · [NAVER Directions 5](https://guide.ncloud-docs.com/docs/en/maps-direction5-api)

## Supabase에 마이그레이션 적용

마이그레이션은 로컬 PGlite에서 실행했다. 운영 적용과 신규 코스 테이블의 웹 연동은 대기 중이다. 기존 장소와 연결하려면 신규 `places.venue_id`에 기존 `venues.id`를 연결한다. 기존 행사와 일정 테이블에는 스키마 변경이 없다.

1. 적용 대상 Supabase 프로젝트에서 기존 행사 마이그레이션 이력을 확인한다. SQL Editor에서 다음 조회로 의존 테이블과 신규 테이블 이름을 확인한다.

   ```sql
   select
     to_regclass('auth.users') as auth_users,
     to_regclass('public.venues') as venues,
     to_regclass('public.regions') as daylog_regions,
     to_regclass('public.courses') as daylog_courses;
   ```

2. `auth_users`와 `venues`가 있고 `daylog_regions`와 `daylog_courses`가 비어 있는 테스트 프로젝트에서 [마이그레이션](../../supabase/migrations/20261201_daylog_courses.sql)을 실행한다. SQL은 트랜잭션으로 신규 테이블과 RLS를 추가하고 서울 지역 및 테마를 등록한다.
3. 등록 결과에서 서울과 자치구·상권의 부모 관계를 확인한다. 비로그인 세션으로 게시 코스만 조회되는지, 테스트 계정 두 개로 상대 계정의 좋아요와 저장이 보이지 않는지 확인한다. 로컬에서는 `node --test --test-name-pattern=마이그레이션 test/daylog.test.js`로 정책을 다시 확인할 수 있다.
4. 테스트 프로젝트 확인과 운영 적용 승인이 끝나면 동일한 SQL을 운영 프로젝트에 적용한다. 운영에 게시할 장소와 사진은 실제 주소, 이미지 사용권 및 게시 상태를 확인한 후 등록한다.

## 검증 결과

- `npm run build`와 수정한 JavaScript 파일의 `node --check`가 통과했다. 프로젝트는 JavaScript로 구성되어 있다.
- `npm test` 93개가 통과했다. 기존 회귀 테스트와 신규 코스 API, 달력 저장 호환, OAuth 복귀 경로, 마이그레이션 RLS를 포함한다.
- Chrome에서 1920, 1440, 1280, 1024, 768, 430, 390, 375px을 확인했다. 브라우저 검증은 키보드 자동완성, 지역·테마 필터, 모바일 메뉴, 이미지 대체, 로딩·오류·재시도, 코스 이동, 좋아요·저장과 일정 추가·삭제를 포함했다.
- 테스트 인증 서버로 이메일 로그인·로그아웃과 계정별 기록 분리를 확인했다. 실제 이메일 계정과 Google, Kakao, Naver 제공자별 로그인은 확인 대기 중이다.
- 기존 설정으로 인증 구성과 서울 공개 행사 API가 HTTP 200을 반환했다. 서울 전체 조회에서는 요청한 최대 3건을 받았고 성동구 조회는 0건이었다.

## 변경 파일

| 영역 | 파일 |
| --- | --- |
| DAYLOG 페이지와 코스 데이터 | `server.js`, `routes/daylog.js`, `lib/daylog-catalog.js`, `public/js/daylog/{app,icons,map}.js` |
| 디자인과 브랜딩 | `public/css/daylog*.css`, `public/assets/daylog/*`, 파비콘 2종, Apple touch icon, `lib/seo.js`, `scripts/verify-seo.js` |
| 기존 화면과 브라우저 저장 | `public/culture-calendar.html`로 이동한 구 홈, `calendar.html`, `explore.html`, `admin.html`, `auth-callback.html`, `public/js/{app,calendar-store,auth,auth-client}.js`, 기존 인증 번들 3개 |
| 데이터베이스와 테스트 | `supabase/migrations/20261201_daylog_courses.sql`, `test/{daylog,google-auth,phase6-pages,seo}.test.js` |
| 문서와 화면 캡처 | `README.md`, 이 보고서와 `screenshots/` |

## Phase 2 진입

코스 제작·공유 개발을 시작할 수 있다. 테스트 Supabase에 마이그레이션을 적용한 뒤 코스 작성과 게시 권한, 코스 조회, 좋아요와 저장의 DB 연동을 붙인다. 운영 도입 전 실제 콘텐츠, 사진 사용권과 OAuth 제공자별 계정 로그인을 확인한다. 항해 시작, 방문 완료, 개인 배 꾸미기는 각 후속 단계에서 연결한다.
