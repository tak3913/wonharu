# Phase 5-SEO 검색엔진 최적화 및 서비스 완성 보고서

작업일: 2026-11-11, Asia/Seoul. 운영 주소: **https://duck-calender.vercel.app/**

## 요약

- 홈 메타데이터, favicon, 공유 이미지, `robots.txt`, `sitemap.xml`을 구현했다. 공개 행사 목록 `/events`와 상세 `/events/:id`도 서버에서 렌더링한다.
- 색인 대상은 Supabase의 `published` 행사 중 장소·지역이 검증되고 정보가 충분한 행사뿐이다. 미승인 행사를 자동 공개하지 않았다.
- KOPIS·문화포털 외부 데이터는 이용 조건을 확인하지 못했다. 그래서 상세 페이지 생성과 사이트맵 등록을 보류했고, 기존 모달 화면은 그대로 유지했다.
- 기존 Express 구조, 로그인, Supabase, KOPIS, 전시 API, 달력, 찜 기능을 유지했다. 인증 번들 3개는 다시 빌드해도 기존과 바이트 단위로 같다.
- 로컬 자동 테스트는 **64/64 통과**했다(기존 54개 + 신규 10개).
- **운영 SEO 검증은 아직 하지 못했다.** 변경을 Git에 푸시하고 Vercel에 재배포해야 한다(10장).

## 1. Vercel 배포 검증 결과

### 1-1. 운영 환경 사전 점검 (배포된 현재 버전, 코드 변경 전)

Claude 데스크톱 내장 브라우저에서 같은 출처의 GET 요청으로 확인했다. 작업 환경에서는 vercel.app으로 나가는 연결이 차단되어 `npm run verify:deployment`를 직접 실행하지 못했고, 같은 항목을 브라우저에서 수동으로 대체 확인했다.

| 항목 | 결과 |
| --- | --- |
| `/`, `/admin.html`, `/auth-callback.html` | 200 |
| 인증·관리자·콜백 번들 3개 | 200, JavaScript |
| `/api/auth/config` | 200, `url`·`anonKey`·`naverProvider`만 반환 |
| `/api/shows?month=2026-11` (KOPIS) | 200, 30건, 약 1.5초 |
| `/api/exhibitions?month=2026-11` (문화포털) | 200, 30건, 약 1.3초 |
| `/api/events?month=2026-11` (Supabase) | 200, **게시 행사 0건** |
| `/api/regions` | 200, 94건 |
| 잘못된 월 / 없는 API | 400 / 404 JSON |
| `/.env`, `/server.js`, `/package.json` | 404 |
| Supabase Auth 설정 | Google·Email 제공자 활성 |
| 익명 `is_seoul_event_admin()` / `event_sources` | `false` / 401 차단 |
| 관리자 화면(비로그인) | 로그인 화면만 표시, 작업 영역 숨김 |
| `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/events` | **404 (이번 작업 전 상태)** |

### 1-2. Vercel 호환성

- 새 라우트는 모두 기존 `server.js`의 Express 앱에 연결했다. 요청 1회에 Supabase 조회만 하고 장기 실행 작업은 없다.
- 수집 CLI·Cron·스케줄러를 연결하지 않았다. `vercel.json`은 수정하지 않았다.
- 응답 캐시: 상세·목록 페이지는 `s-maxage=600`, 사이트맵은 `s-maxage=3600`에 `stale-while-revalidate`를 적용했다. 5xx는 `no-store`다.
- Supabase 오류가 나면 HTML 503과 `Retry-After`를 반환한다. 사이트맵은 일부만 만들지 않고 503을 반환해, 검색엔진이 페이지가 삭제된 것으로 오해하지 않게 했다.
- 정적 파일 라우팅: favicon, 공유 이미지, `detail.css`는 `public/`에 두어 Vercel CDN이 제공한다. 그 밖의 알 수 없는 경로는 Express가 HTML 404(`noindex`)로 응답한다.
- 환경변수: `SITE_URL`을 선택 항목으로 추가했다. 값이 없거나 잘못되면 운영 주소를 기본값으로 쓴다. 필수 환경변수는 늘지 않았다.

### 1-3. Google OAuth

이번 작업에서는 인증 코드를 변경하지 않았다. Google OAuth 회귀 테스트는 로컬에서 통과했다. Phase 5 보고서에 남아 있던 운영 Supabase Site URL·Redirect URLs 저장 확인과 실제 Google 계정 로그인 성공은 **사용자 인증이 필요해 검증하지 않았다**. 따라서 성공으로 보고하지 않는다.

## 2. SEO 기본 설정 결과

| 항목 | 구현 |
| --- | --- |
| title | `덕질달력 \| 서울·경기·인천 공연·전시 일정과 문화생활 달력` |
| meta description | 명령서 문구 그대로 |
| canonical | `https://duck-calender.vercel.app/` |
| robots | `index, follow, max-image-preview:large` |
| Open Graph | site_name, locale `ko_KR`, type, title, description, url, image(1200×630), alt |
| Twitter Card | `summary_large_image`, title, description, image |
| favicon | `/favicon.ico`(16·32·48), `/favicon.svg`, `/apple-touch-icon.png`(180) |
| 공유 이미지 | `/assets/og-image.jpg`. 기존 `seoul-hero.png`를 1200×630으로 자르고 브랜드명·슬로건을 얹었다(94KB). 외부 이미지는 쓰지 않았다. |
| 구조화 데이터 | WebSite JSON-LD |
| lang | `ko` 유지 |
| 제목 구조 | 홈 H1 1개(슬로건), 섹션 H2, 카드·사이드 H3. 상세는 H1 제목과 H2 소개·일정 확인 방법 |
| 내부 링크 | 홈 푸터에 `/events` 실제 HTML 링크 |

`admin.html`과 `auth-callback.html`에는 `noindex, nofollow`를 넣었다. 기존 보라색 디자인과 레이아웃은 유지했다.

## 3. robots.txt 및 sitemap.xml

### robots.txt (`GET /robots.txt`)

```
User-agent: *
Allow: /
Disallow: /admin.html
Disallow: /auth-callback.html
Disallow: /api/auth/
Disallow: /?detail=
Sitemap: https://duck-calender.vercel.app/sitemap.xml
```

- `/api/`의 공개 공연·전시 API는 Google이 홈을 렌더링할 때 읽을 수 있도록 차단하지 않았다. 대신 모든 `/api` 응답에 `X-Robots-Tag: noindex`를 붙였다.
- 개인 일정과 찜은 브라우저 저장소에 있고 URL이 없다. 로그인은 모달이라 별도 URL이 없다.
- `/?detail=`은 상세 페이지의 ‘내 달력에 담기·찜하기’ 링크다. 링크에 `rel="nofollow"`를 붙였고, 이 URL은 홈 canonical을 따른다.
- robots.txt는 보안 장치가 아니다. 접근 제어는 기존 Supabase Auth와 RLS를 그대로 사용한다.
- 차단과 `noindex`를 함께 쓸 때의 한계가 있다. robots로 차단된 URL은 크롤러가 `noindex` 태그를 읽지 못한다. 그래서 외부 링크가 있으면 내용 없이 URL만 노출될 수 있다. 명령서대로 차단을 유지했고, `noindex`는 다른 봇과 직접 방문에 대한 보조 장치다.

### sitemap.xml (`GET /sitemap.xml`)

요청할 때 Supabase에서 생성하고 CDN에 1시간 캐시한다. 그래서 게시·보관 변경이 재배포 없이 최대 1시간 안에 반영된다.

| 포함 | 조건 |
| --- | --- |
| 홈 `/` | 항상 |
| `/events` | 진행 중·예정인 색인 가능 행사가 1건 이상일 때 |
| `/events/<uuid>` | `published`, 장소·지역 `verified`, 서울·경기·인천, 정보 충분(4장), `lastmod`=`updated_at` |

draft·archived 행사, 미검증 장소, 수도권 외 지역, 정보가 부족한 행사, 관리자 화면, 콜백, 검색·필터 조합(쿼리 문자열 URL)은 넣지 않는다. 데이터가 없으면 홈만 넣고, 가짜 URL은 만들지 않는다. 사이트맵 URL이 실제로 200이고 canonical과 일치하는지 테스트와 `verify:seo`로 확인한다.

**현재 운영 DB에는 게시 행사가 0건이다.** 따라서 배포 후 사이트맵에는 홈 1개만 들어간다. 관리자가 행사를 검토해 게시하면 자동으로 추가된다.

## 4. 공연·전시 상세 URL 구조

| URL | 대상 | 응답 |
| --- | --- | --- |
| `/events` | 진행 중·예정 게시 행사 목록(최대 200건) | 200. 색인 가능 행사가 없으면 `noindex` |
| `/events/<uuid>` | Supabase 게시 행사 | 200. 정보가 부족하면 `noindex` |
| `/events/<대문자 UUID>` | 같은 행사 | 301 → 소문자 정규 URL |
| `/events/<없는 ID·draft·archived·미검증 장소>` | - | 404, `noindex` |
| `/events/<UUID 형식이 아님>` | - | 404 |
| `/exhibitions/<id>`, `/shows/<id>` | KOPIS·문화포털 외부 행사 | 404(보류, 아래 참고) |
| Supabase 장애 | - | 503, `Retry-After`, `noindex`, `no-store` |

색인 정보 기준: 제목, 시작일, 종료일, 장소명, 주소가 모두 있고 설명이 20자 이상이어야 한다. 하나라도 부족하면 페이지는 사람에게 보여주되 `noindex`로 두고 사이트맵에서 뺀다.

상세 페이지에 표시하는 항목:

- 기본 정보: 제목, 포스터(없으면 대체 그림), 기간, 장소, 지역, 주소, 분류·장르, 상태
- 있을 때만 표시: 공연 시간, 관람 시간, 연령, 가격, 출연
- 안내: 소개, 일정 확인 방법, 출처
- 버튼: ‘내 달력에 담기’, ‘찜하기’

- **달력·찜 연결**: 기존 기능을 그대로 쓴다. 두 버튼은 `/?detail=db:<uuid>&action=save|favorite`로 이동하고, 홈에서 기존 상세 모달을 연다. `save`이면 날짜 선택창을 바로 띄운다. 링크 처리 후 주소에서 쿼리를 지운다.
- **모달 보강**: 기존 상세 모달에 ‘찜하기/찜 해제’ 버튼을 추가했다. 게시 행사에는 ‘상세 페이지 열기’ 링크도 추가했다.
- **공식 예매 링크**: DB 행사에는 검증된 예매 링크 필드가 없어 표시하지 않는다.
- **전시**: DB 카테고리에 전시가 없다. 전시는 문화포털 외부 데이터뿐이라 상세 페이지를 보류했다.
- **외부 데이터 보류 이유(C-3)**: KOPIS와 문화포털(공공데이터포털)의 재사용 조건(출처 표시 방식, 공공누리 유형, 상업적 이용 가능 여부)을 공식 문서로 확인하지 못했다. 외부 행사가 DB 게시 행사와 중복될 위험도 있다. 그래서 외부 행사는 기존 홈 카드와 모달에서만 보여준다. 조건을 확인하면 `routes/seo.js`의 보류 라우트를 교체해 확장한다.

## 5. 서버 렌더링 결과

- `/events/:id`와 `/events`는 Express가 완성된 HTML을 반환한다. JavaScript 없이도 제목, 날짜, 장소, 설명, canonical, robots, OG/Twitter 메타, JSON-LD가 HTML에 들어 있다. 테스트에서 `fetch` 원문 HTML로 확인했다.
- 사용자가 보는 내용과 검색엔진이 받는 HTML은 같다. 상세 페이지에는 클라이언트 스크립트가 없다.
- 모든 DB 값은 HTML 이스케이프한다. JSON-LD 안의 `<`, `>`, `&`도 이스케이프해 `</script>` 삽입을 막는다(테스트 포함).
- 홈은 기존 정적 `index.html`을 유지했다. 게시 행사 카드는 이제 `<a href="/events/<uuid>">` 실제 링크다. 일반 클릭은 기존처럼 모달을 열고, 새 탭 열기·크롤러는 상세 페이지로 간다. 외부 KOPIS·전시 카드는 기존 버튼을 유지했다.
- 상세 → 목록 → 홈으로 이어지는 탐색 경로(breadcrumb)와 상단·하단 메뉴 링크를 추가했다.

## 6. JSON-LD 구조화 데이터

| 페이지 | 유형 |
| --- | --- |
| 홈 | `WebSite` |
| 상세 | `Event` 하위 유형 + `BreadcrumbList` |
| 목록 | `BreadcrumbList` |

상세 페이지 유형은 장르로 정한다.

- 연극·뮤지컬: `TheaterEvent`
- 음악·국악: `MusicEvent`
- 무용: `DanceEvent`
- 축제: `Festival`
- 그 외: `Event`

| 필드 | 처리 |
| --- | --- |
| name, url | 항상 |
| description | 소개가 있을 때(500자 이내) |
| startDate, endDate | DB 기간을 `YYYY-MM-DD` 날짜로만 넣는다. 회차 시각은 추정하지 않는다. |
| location | 검증된 장소명과 주소(PostalAddress, KR, 시·도, 시군구) |
| eventStatus | `scheduled`→EventScheduled, `cancelled`→EventCancelled. 그 밖의 상태는 생략 |
| eventAttendanceMode | Offline(검증된 실제 장소) |
| image | https 포스터가 있을 때만 |
| organizer, offers, performer | **생략**. 검증된 주최 정보가 없고, 가격이 구조화되지 않은 텍스트이기 때문 |

**리치 결과 요건**: `lib/seo.js`의 `richResultCheck()`가 판정한다. 기본 필드(이름, 날짜, 장소·주소)가 있으면 `eligibleBasics=true`다. 다만 시작 시각은 확인하지 않으므로 항상 `timeConfirmed=false`이고 ‘시작 시각 미확인’으로 표시한다. Google은 날짜만 있는 Event도 받지만, 시각·주최·가격이 없으면 경고가 나오거나 리치 결과가 표시되지 않을 수 있다. 구조화 데이터가 있다고 리치 노출이 보장되지는 않는다.

추후 개선: `event_occurrences.starts_at` 회차 데이터가 검증되어 쌓이면 시각을 넣을 수 있다.

## 7. 모바일 성능 및 접근성

로컬 Playwright Chromium으로 측정했다(390×844 모바일, 1366×900 데스크톱). 외부 API는 같은 모양의 응답으로 대체했다.

| 화면 | 상태 | CLS | 가로 넘침 | H1 |
| --- | --- | --- | --- | --- |
| 모바일 홈 | 200 | 0 | 없음 | 1 |
| 모바일 `/events/<id>` | 200 | 0 | 없음 | 1 |
| 모바일 `/events` | 200 | 0 | 없음 | 1 |
| 모바일 404 | 404 | 0 | 없음 | 1 |
| 데스크톱 홈 | 200 | 0.17 (변경 전 0.24) | 없음 | 1 |
| 데스크톱 상세·목록 | 200 | 0 | 없음 | 1 |

- **LCP 이미지**: 첫 화면의 히어로 배경은 1.95MB PNG였다. 이를 WebP 1600px(69KB)와 800px 모바일용(23KB)으로 바꾸고, 화면 크기별로 `preload`·`fetchpriority=high`를 적용했다. 원본 PNG는 지우지 않았다.
- **CLS**: 상세 포스터 영역은 `aspect-ratio`로 공간을 예약했다. 데스크톱 홈의 0.17은 카드 데이터가 도착할 때 추천 영역이 나타나며 생기는 기존 문제다. 변경 전 0.24보다 줄었다. 완전히 해결하려면 추천 영역의 자리를 미리 잡아야 한다(후속 과제).
- **JavaScript**: 상세 페이지에는 클라이언트 JavaScript가 없다. 홈의 Supabase 인증 번들(약 229KB)은 로그인 기능에 필요해 유지했다. 지연 로딩은 인증 회귀 위험이 있어 이번 범위에서 제외했다.
- **INP**: 카드 클릭은 기존 모달 동작을 그대로 쓰고 무거운 처리를 추가하지 않았다. 실측은 배포 후 PageSpeed Insights 또는 Search Console의 Core Web Vitals로 확인해야 한다.
- **API 응답 속도(운영)**: KOPIS 약 1.5초, 문화포털 약 1.3초, Supabase 약 0.9초. 외부 API 지연은 기존과 같다.
- **기능 흐름(모바일·데스크톱 모두 통과)**: 카드 클릭으로 모달 열기 → 찜 토글. 상세 페이지 ‘내 달력에 담기’ → 홈 날짜 선택 → `localStorage` 저장. 페이지 오류는 0건이었다.
- **접근성**: breadcrumb `nav`와 `aria-current`, `dl` 정보 목록, 포스터 `alt`, 버튼 `aria-pressed`를 적용했다. 기존 focus-visible 스타일도 유지했다.

## 8. 수정 파일 목록

### 신규

| 파일 | 내용 |
| --- | --- |
| `lib/seo.js` | 사이트 상수, `SITE_URL` 검증, 색인 판단, 리치 결과 판정, JSON-LD, robots, sitemap, 상세·목록·404·503 HTML |
| `routes/seo.js` | `/robots.txt`, `/sitemap.xml`, `/events`, `/events/:id`, 외부 상세 보류 라우트 |
| `public/css/detail.css` | 서버 렌더링 페이지 스타일(기존 토큰 재사용, 모바일 대응) |
| `public/favicon.ico`, `public/favicon.svg`, `public/apple-touch-icon.png` | 기존 브랜드 마크 기반 아이콘 |
| `public/assets/og-image.jpg` | 공유 이미지 1200×630 |
| `public/assets/seoul-hero-1600.webp`, `public/assets/seoul-hero-800.webp` | 히어로 최적화 이미지 |
| `scripts/verify-seo.js` | 운영 SEO 읽기 전용 검증(`npm run verify:seo`) |
| `test/seo.test.js` | 신규 SEO 테스트 10개 |
| `docs/search-engine-registration.md` | 검색엔진 등록 안내 |
| `docs/phase5-seo-completion.md` | 이 문서 |

### 수정

| 파일 | 변경 |
| --- | --- |
| `server.js` | SEO 라우터 연결, `/api` 응답에 `X-Robots-Tag: noindex`, HTML 404 대체 처리 |
| `lib/public-events.js` | 매핑에 `regionName`·`updatedAt` 추가(기존 필드는 그대로), `listPublished()` 추가(기존 공개 조건 재사용) |
| `public/index.html` | 메타·OG·Twitter·favicon·preload·WebSite JSON-LD, 푸터 `/events` 링크 |
| `public/admin.html`, `public/auth-callback.html` | `noindex, nofollow`, favicon |
| `public/js/app.js` | 게시 행사 카드 실제 링크, 모달 찜 버튼·상세 링크, `/?detail=` 진입 처리 |
| `public/css/style.css` | 히어로 이미지를 WebP로(모바일 800px) |
| `public/css/refinements.css` | 링크 카드, 모달 찜·상세 링크 스타일 |
| `package.json` | `verify:seo` 스크립트(의존성 변경 없음) |
| `.env.example`, `README.md` | `SITE_URL` 안내, SEO 문서 링크 덧붙임 |

Codex 작업 파일(`vercel.json`, `.vercelignore`, `scripts/verify-deployment.js`, `test/vercel-deployment.test.js`, `test/google-auth.test.js`, `docs/phase5-vercel-deployment.md`)은 수정하지 않았다. `.env.example`과 `README.md`는 Codex의 미커밋 변경 뒤에 내용을 덧붙이기만 했다. 반영 직전에 대상 파일이 작업 시작 시점과 같은지 체크섬으로 확인했다.

## 9. 전체 테스트 결과

```sh
npm run build
npm test            # node --test
```

- **로컬 64/64 통과**(기존 54개 + 신규 10개). 실행 환경은 Node 22다. `package.json`의 engines는 이후 26.x로 변경했다(Node 보안 패치 대응). 26 환경에서의 재테스트는 사용자 로컬에서 필요하다.
- 신규 테스트가 다루는 항목:
  - 홈 메타·canonical·OG·favicon·H1
  - robots.txt 내용
  - sitemap 포함·제외 규칙, 데이터 없음, 장애 시 503
  - 상세 SSR 본문·canonical·OG·JSON-LD 필드, 미검증 필드 생략
  - 정보 부족 행사 `noindex`
  - draft 행사 404(실제 공개 서비스의 필터 사용), 없는 ID·잘못된 ID 404, 대문자 ID 301
  - 외부 상세 404, DB 장애 503
  - 목록 실제 링크·종료 행사 제외·빈 목록 `noindex`
  - API `noindex` 헤더
  - 리치 결과 판정, `SITE_URL` 검증
  - JSON-LD 스크립트 이스케이프
  - `verify:seo` 스크립트 로컬 전체 통과
- 회귀: 기존 공연·전시·공개 행사 API, Google OAuth, 관리자, 수집, Vercel 배포 테스트 54개가 모두 통과했다.
- 모바일 반응형은 7장의 Playwright 측정으로 확인했다(자동 테스트 파일에는 넣지 않았다. Playwright가 프로젝트 의존성이 아니기 때문).
- **운영 배포 SEO 검증: 미실시.** 변경이 아직 배포되지 않았다. 배포 후 아래를 실행한다.

  ```sh
  npm run verify:seo -- https://duck-calender.vercel.app
  ```

  확인 항목:
  - 홈 200·메타·canonical
  - OG 이미지·favicon 200
  - robots 200
  - sitemap 200, 각 URL 200·canonical 일치·JSON-LD
  - 없는 상세 404·`noindex`
  - 관리자·콜백 `noindex`
  
  게시 행사가 0건이면 공개 상세 200 검사는 ‘보류’로 표시된다.

## 10. 검색엔진 등록 전에 사용자가 해야 할 작업

1. 변경 파일을 검토하고 직접 Git commit·push한다(Claude는 Git 작업을 하지 않았다). Vercel Production 재배포가 끝났는지 확인한다.
2. 배포 후 `npm run verify:seo -- https://duck-calender.vercel.app`과 `npm run verify:deployment -- https://duck-calender.vercel.app 2026-11`을 실행한다.
3. (선택) Vercel 환경변수 `SITE_URL=https://duck-calender.vercel.app`을 설정한다. 값이 없으면 같은 값을 기본으로 쓴다.
4. Phase 5에서 남은 Supabase Site URL·Redirect URLs와 Google Cloud origin 저장을 확인하고, 운영 Google 로그인을 직접 확인한다.
5. 관리자 화면에서 공개할 행사를 검토·게시한다. 현재 게시 행사가 0건이라 상세 페이지와 사이트맵 항목이 없다. 자동 게시는 하지 않았다.
6. 커스텀 도메인을 쓸 계획이면 검색엔진 등록 전에 연결하고 `SITE_URL`과 `index.html`의 canonical·OG 주소를 바꾼다.
7. `docs/search-engine-registration.md`에 따라 Google Search Console과 네이버 서치어드바이저에 등록한다. 소유권 확인 태그·파일은 추가한 뒤 재배포가 필요하다.
8. 외부 KOPIS·전시 상세 페이지가 필요하면 각 제공처의 이용 조건(출처 표시, 공공누리 유형, 상업적 이용 가능 여부)을 확인해 결정한다.
9. 작업 중 `.runtime/claude-snapshot.tgz`(코드 사본, `.env` 제외, Git 무시 경로)를 만들었다. 필요 없으면 삭제한다.

## 11. 미완료 항목과 이유

| 항목 | 상태 | 이유 |
| --- | --- | --- |
| 운영 SEO 검증(robots·sitemap·상세 200·404 등) | 미실시 | 변경이 아직 배포되지 않음. 사용자 푸시·재배포 후 `verify:seo` 실행 필요 |
| 운영 `verify:deployment` 스크립트 실행 | 브라우저 수동 확인으로 대체 | 작업 환경에서 vercel.app 연결이 차단됨 |
| 운영 Google 로그인 성공·세션 복원 | 미검증 | 실제 Google 계정 인증 필요. 성공으로 보고하지 않음 |
| 공개 상세 페이지의 실제 운영 200 | 확인 불가 | 운영 DB에 게시 행사가 0건. 승인 없이 게시하지 않음 |
| KOPIS·문화포털 외부 상세 페이지·사이트맵 | 보류 | 재사용 조건, 정확성, DB 행사와의 중복 처리를 확인하지 못함(C-3) |
| 전시 상세 페이지 | 보류 | DB에 전시 카테고리가 없고, 전시는 외부 데이터뿐 |
| Event 리치 결과의 시작 시각·주최·가격 | 생략 | 검증된 데이터가 없음. 추정 금지 |
| 데스크톱 홈 CLS 0.17 | 개선했으나 남음 | 기존 추천 영역이 늦게 나타나는 구조. UI 재설계 범위 밖 |
| 인증 번들 지연 로딩 | 미적용 | 로그인 회귀 위험 |
| 실제 Core Web Vitals(INP 등) | 미측정 | 실제 사용자 데이터는 배포 후 PageSpeed·Search Console에서 확인 |
| 검색엔진 등록·소유권 인증 | 범위 제외 | 명령서 지시 |

운영 DB 변경, 행사 게시, KOPIS 수집, 스케줄러 활성화, 관리자 권한 변경, 데이터 삭제, Git 작업은 하지 않았다. Google Client Secret과 Supabase secret/service_role 키는 코드·문서·응답에 넣지 않았다.

## 부록. 운영 배포 후 확인 (2026-11-11, Node 26 설정·의존성 보안 패치 반영 배포)

Claude 데스크톱 내장 브라우저에서 운영 주소에 같은 출처 GET 요청을 보내 확인했다.

- 홈: HTTP 200. 새 title, canonical(`https://duck-calender.vercel.app/`), og:image, WebSite JSON-LD 출력. WebP 히어로 이미지 200.
- `/robots.txt` 200, 내용이 명세와 일치한다. `/sitemap.xml` 200, 게시 행사가 0건이라 홈 1개 URL만 있다.
- `/favicon.ico`, `/assets/og-image.jpg`, `/css/detail.css`: 각각 200.
- `/events`: 200. 색인 가능한 행사가 없어 `X-Robots-Tag: noindex`가 붙는다.
- 존재하지 않는 `/events/<uuid>`: 404, noindex. `/shows/:id`, `/exhibitions/:id`: 404(보류 정책).
- 공개 API(shows·exhibitions·events·auth/config): 200, 모든 응답에 `X-Robots-Tag: noindex`.
- 잘못된 월: 400. 없는 API: 404. `.env`·`server.js`·`package.json`·SQL·수집 CLI: 404.
- `/admin.html`, `/auth-callback.html`: 200, noindex 메타 포함. 인증 번들 3개: 200.
- 모바일 375px 홈: 카드 11개 표시, 가로 넘침 없음, 오류 메시지 없음.
- 빌드 로그의 `npm warn Unknown env config "cache-dir"`는 npm 설정 이름에 대한 경고로, 배포 결과에는 영향이 없다.
- 미확인: 운영 Google 로그인. 게시 행사 상세 페이지 200 검사는 게시 행사가 0건이라 할 수 없었다.
