# 검색엔진 등록 안내 (Google Search Console · 네이버 서치어드바이저)

작성일: 2026-11-11, Asia/Seoul. 이 문서는 등록 준비 안내이며, 실제 등록과 소유권 인증은 사용자가 직접 진행한다.

대상 사이트: `https://duck-calender.vercel.app`
사이트맵: `https://duck-calender.vercel.app/sitemap.xml`
robots.txt: `https://duck-calender.vercel.app/robots.txt`

## 0. 등록 전 확인

1. Phase 5-SEO 코드를 Git에 반영하고 Vercel **Production** 배포가 끝났는지 확인한다.
2. 아래 명령이 모두 통과하는지 확인한다. 읽기 전용 GET만 보낸다.

   ```sh
   npm run verify:seo -- https://duck-calender.vercel.app
   npm run verify:deployment -- https://duck-calender.vercel.app 2026-11
   ```

3. 공개 상세 페이지를 검색에 노출하려면 관리자 화면에서 행사를 검토·게시(`published`)해야 한다. 게시 행사가 없으면 사이트맵에는 홈만 들어간다. 이것은 정상이다.
4. 커스텀 도메인을 쓸 계획이면 **등록 전에** 연결한다. 도메인이 바뀌면 Vercel 환경변수 `SITE_URL`과 `public/index.html`의 canonical·OG 주소를 함께 바꾸고 다시 배포한 뒤 등록한다. 나중에 바꾸면 Search Console의 주소 변경 절차가 필요하다.

## 1. Google Search Console

### 속성 추가와 소유권 확인

1. [Google Search Console](https://search.google.com/search-console)에 로그인 → **속성 추가**.
2. `vercel.app` 하위 도메인은 DNS를 직접 관리할 수 없으므로 **URL 접두어** 속성으로 `https://duck-calender.vercel.app/`를 입력한다. (커스텀 도메인이면 DNS TXT 레코드를 쓰는 **도메인** 속성을 권장한다.)
3. 확인 방법 중 하나를 고른다.
   - **HTML 태그**: Google이 주는 `<meta name="google-site-verification" content="...">`를 `public/index.html`의 `<head>`에 추가 → 배포 → **확인**.
   - **HTML 파일**: 내려받은 `googleXXXX.html`을 `public/`에 그대로 넣고 배포 → `https://duck-calender.vercel.app/googleXXXX.html`이 200인지 확인 → **확인**.
   - 확인용 태그·파일은 인증 후에도 지우지 않는다. 지우면 소유권이 해제될 수 있다.

### 사이트맵 제출

1. 왼쪽 메뉴 **Sitemaps** → `sitemap.xml` 입력 → **제출**.
2. 상태가 **성공**인지, 발견된 URL 수가 게시 행사 수(+ 홈, + 진행 중 행사가 있으면 `/events`)와 맞는지 확인한다.
3. 사이트맵은 요청 시 Supabase에서 생성되고 CDN에 최대 1시간 캐시된다. 행사를 게시·보관하면 1시간 안에 반영된다. 다시 제출할 필요는 없다.

### URL 검사와 색인 요청

1. 상단 검색창에 `https://duck-calender.vercel.app/` 입력 → **실시간 URL 테스트**.
2. **페이지 색인 생성 가능**, 사용자 선언 canonical이 같은 주소인지 확인한다. **테스트된 페이지 보기**에서 HTML에 제목·설명이 있는지 본다.
3. 게시 행사 상세(`/events/<uuid>`)도 같은 방식으로 검사하고 **색인 생성 요청**을 누른다. 요청 횟수에는 일일 한도가 있으니 대표 페이지만 요청한다.
4. 구조화 데이터는 [리치 결과 테스트](https://search.google.com/test/rich-results)로 상세 URL을 확인한다. 현재 행사 데이터는 날짜만 있고 회차 시각이 없으므로 Event 리치 결과에 경고가 나오거나 리치 결과가 표시되지 않을 수 있다(보고서 6장).

### 색인 상태 확인

- **페이지**(색인 생성 보고서): 며칠~몇 주 뒤 `색인이 생성됨` 수를 확인한다.
- `robots.txt에 의해 차단됨`에 `/admin.html`, `/auth-callback.html`, `/api/auth/`, `/?detail=`가 보이는 것은 의도된 결과다.
- `'noindex' 태그에 의해 제외됨`에는 정보가 부족한 행사, 404 페이지가 나올 수 있다. 이것도 의도된 결과다.
- `발견됨 - 현재 색인이 생성되지 않음`은 신규 사이트에서 흔하다. 콘텐츠가 쌓이면 개선된다.
- `site:duck-calender.vercel.app` 검색으로 노출을 대략 확인할 수 있다.

## 2. 네이버 서치어드바이저

### 사이트 등록과 소유 확인

1. [네이버 서치어드바이저](https://searchadvisor.naver.com/) 로그인 → **웹마스터 도구** → 사이트 등록에 `https://duck-calender.vercel.app` 입력.
2. 소유 확인 방법을 고른다.
   - **HTML 태그**: `<meta name="naver-site-verification" content="...">`를 `public/index.html`의 `<head>`에 추가 → 배포 → **소유확인**.
   - **HTML 파일**: 내려받은 `naverXXXX.html`을 `public/`에 넣고 배포 → **소유확인**.
3. 확인용 태그·파일은 계속 유지한다.

### 사이트맵·RSS 제출

1. **요청 → 사이트맵 제출**에 `https://duck-calender.vercel.app/sitemap.xml` 입력.
2. RSS는 현재 제공하지 않는다. 제출하지 않는다.

### 검증·수집 확인

1. **검증 → robots.txt**에서 수집 허용 상태를 확인한다. 공개 페이지 `/`, `/events`, `/events/<uuid>`가 허용되어야 한다.
2. **검증 → 웹페이지 최적화**에 홈과 대표 상세 URL을 넣어 제목·설명·Open Graph가 인식되는지 확인한다.
3. **요청 → 웹페이지 수집**에 홈과 주요 상세 URL을 요청한다.
4. **리포트 → 사이트 진단·수집 현황**에서 수집 오류(4xx/5xx)를 확인한다. 5xx가 반복되면 Vercel 함수 로그와 Supabase 상태를 확인한다.

## 3. 등록 이후 운영 체크리스트

- 행사 게시 후 1시간 안에 `/sitemap.xml`에 해당 URL이 보이는지 확인한다.
- 행사를 `archived`로 바꾸면 상세 URL은 404가 되고 사이트맵에서 빠진다. 검색 결과에서 사라지기까지 시간이 걸린다.
- 정보가 부족한(설명 20자 미만, 주소·기간 누락) 행사는 페이지는 열리지만 `noindex`이고 사이트맵에 없다. 내용을 보완하면 자동으로 색인 대상이 된다.
- 소유권 확인 태그나 파일을 추가하면 Git 반영과 재배포가 필요하다.
