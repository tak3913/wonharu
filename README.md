# DAYLOG · 데이로그

누군가의 항로, 나만의 모험.

DAYLOG에서 서울의 하루 코스를 탐험하고 마음에 드는 코스를 내 일정에 담을 수 있습니다. 코스는 현재 샘플 데이터로 제공됩니다. 기존 공연·전시 검색과 공개 행사 목록은 각각 `/explore`와 `/events`에서 열 수 있습니다.

[Phase 1 결과와 DB 적용 절차](docs/daylog-phase1/README.md)

## 실행

저장소의 `package.json`에 맞춰 Node.js 26을 사용합니다.

```bash
npm install
cp .env.example .env
```

`.env`의 `KOPIS_API_KEY`에는 [KOPIS 서비스 키](https://kopis.or.kr/por/cs/openapi/openApiList.do?menuId=MNU_00074), `CULTURE_API_KEY`에는 [공공데이터포털에서 발급받은 문화포털 키](https://www.culture.go.kr/portal/main/contents.do?menuNo=200155)를 넣습니다. 두 키는 서로 다릅니다.

로그인에는 Supabase의 Project URL과 **anon/publishable key**를 `SUPABASE_URL`, `SUPABASE_ANON_KEY`에 넣습니다. `service_role` 키는 사용하지 마세요. Supabase anon/publishable key는 공개 클라이언트 키이며, 공연·전시 API 키는 계속 서버에서만 사용합니다.

```bash
npm run dev
```

`http://localhost:4000`을 엽니다(`.env`에서 `PORT=4000`인 경우). `PORT`의 기본값은 `3000`입니다. 한쪽 키만 있으면 해당 정보만 표시하고 다른 쪽의 설정 오류를 안내합니다. 키는 Node 서버에서만 사용하며 브라우저로 전달되지 않습니다. `.env`를 바꾼 뒤에는 서버를 다시 시작해야 합니다.
터미널에서 서버가 실행 중인 상태로 페이지를 열어야 상세 정보도 표시됩니다. 화면에 `서버에 연결하지 못했습니다`가 나오면 `npm run dev`를 다시 실행하고 페이지를 새로고침하세요.

달력 날짜를 누르면 API에서 그날 진행 중인 공연·전시를 따로 조회합니다. `달력에 추가`를 누르면 그 날짜에만 저장되고, `정보 보기`로 원본 상세를 다시 조회합니다. `삭제`로 빼거나 같은 브라우저에서 새로고침해도 일정이 유지됩니다. 일정은 현재 브라우저의 `localStorage`에 저장됩니다. 게스트와 각 로그인 계정의 일정은 분리되며, 다른 기기에는 동기화되지 않습니다. 기존 게스트 일정은 로그인 계정으로 자동 이전되지 않습니다.

## 로그인 설정

Google 로그인과 관리자 계정 연결의 현재 설정값·설정 순서·검증 결과는 [Phase 4-C 보고서](docs/phase4c-google-auth.md)를 확인하세요.

1. Supabase Dashboard → Authentication → Providers에서 **Email**을 활성화합니다. 이메일 확인을 사용하는 경우 메일 발송 설정도 확인하세요.
2. Authentication → URL Configuration에서 Site URL을 로컬 주소(예: `http://localhost:4000`)로 설정하거나 Redirect URLs에 `http://localhost:4000/**`를 추가합니다. 배포 주소도 별도로 등록합니다.
3. [Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [Kakao](https://supabase.com/docs/guides/auth/social-login/auth-kakao) 제공자를 Supabase에서 활성화하고, 각 개발자 콘솔에 Supabase Dashboard가 안내하는 콜백 URL(`https://<project-ref>.supabase.co/auth/v1/callback`)을 등록합니다. OAuth Client Secret은 각 제공자 콘솔과 Supabase Dashboard에만 넣습니다.
4. 네이버 버튼은 기본적으로 `custom:naver` 제공자로 연결됩니다. Supabase의 [Custom OAuth/OIDC Providers](https://supabase.com/docs/guides/auth/custom-oauth-providers)에서 **OIDC 자동 탐색** 제공자를 같은 ID로 만들고 Issuer URL을 `https://nid.naver.com`으로 설정하세요. [네이버 공식 가이드](https://developers.naver.com/docs/login/devguide/devguide.md)는 이 주소의 OIDC 탐색 문서를 제공합니다. Supabase가 표시하는 콜백 URL을 네이버 애플리케이션에 등록하고 Client ID/Secret은 Supabase Dashboard에만 입력합니다. 다른 ID를 쓰면 `.env`의 `NAVER_AUTH_PROVIDER`를 변경하세요. 네이버는 Supabase 기본 제공자가 아니므로 실제 계정의 첫 로그인은 별도 검증이 필요합니다.

이메일 가입, 확인 메일, 로그인, 비밀번호 재설정 메일, 로그아웃과 OAuth 복귀를 브라우저에서 처리합니다. 메일 발송과 OAuth 동의 화면은 Supabase 및 각 제공자 설정이 완료되어야 실제로 검증할 수 있습니다.

## 검증

```bash
npm test
```

목록과 상세 XML 변환, 빈 결과, 잘못된 응답, 입력 검증을 테스트합니다. 실제 API 호출은 각각의 키가 필요하므로 키를 설정한 뒤 브라우저에서 월 이동, 공연·전시 카드, 상세와 원문 링크를 확인합니다.

## 기존 공연·전시 API

- `GET /api/shows?month=YYYY-MM&page=1`: 해당 월과 기간이 겹치는 공연을 KOPIS 목록에서 30개씩 가져옵니다.
- `GET /api/shows?date=YYYY-MM-DD&page=1`: 해당 날짜에 진행 중인 공연을 100개씩 조회합니다.
- `GET /api/shows/:id`: 공연 상세와 예매처 링크를 가져옵니다.
- `GET /api/exhibitions?month=YYYY-MM&page=1`: 문화포털 전시 분류(`D000`) 목록을 30개씩 가져옵니다.
- `GET /api/exhibitions?date=YYYY-MM-DD&page=1`: 해당 날짜의 전시를 100개씩 조회합니다.
- `GET /api/exhibitions/:id`: 전시 상세를 가져옵니다.
- 달력은 처음에는 비어 있고 선택한 날짜에 추가한 항목만 표시합니다. 날짜별 후보는 별도 API 요청으로 찾고 시작일과 종료일을 다시 확인합니다. 공연 회차는 `dtguidance`(공연 시간)로 상세 화면에서 확인합니다.
- 공연 상태는 KOPIS의 `prfstate`를 사용합니다. 실시간 티켓팅 상태는 이 API에서 제공하지 않아 예매처 링크에서 확인해야 합니다. 전시 휴관일도 전시관에서 확인해야 합니다.
- 로그인과 회원가입은 Supabase Auth를 사용합니다. 내 일정은 브라우저에 저장됩니다.

[KOPIS 공식 Open API 개발가이드](https://kopis.or.kr/upload/openApi/%EA%B3%B5%EC%97%B0%EC%98%88%EC%88%A0%ED%86%B5%ED%95%A9%EC%A0%84%EC%82%B0%EB%A7%9DOpenAPI%EA%B0%9C%EB%B0%9C%EA%B0%80%EC%9D%B4%EB%93%9C.pdf)와 [문화포털 공식 개발가이드](https://www.culture.go.kr/portal/main/contents.do?menuNo=200155)를 기준으로 합니다.

## Vercel 배포

Express 서버와 `public/`을 유지한 배포 설정, 환경변수, 실제 서비스 검증 결과는 [Phase 5 보고서](docs/phase5-vercel-deployment.md)를 확인하세요.

## 검색엔진 최적화(SEO)

`/robots.txt`, `/sitemap.xml`, 게시 행사 목록 `/events`, 게시 행사 상세 `/events/:id`는 Express에서 서버 렌더링합니다. 사이트맵에는 Supabase에서 `published`이고 장소·지역이 검증된 행사 중 정보가 충분한 페이지만 들어갑니다. 구조, 색인 정책, 검증 명령(`npm run verify:seo -- <origin>`)과 검색엔진 등록 안내는 [Phase 5-SEO 보고서](docs/phase5-seo-completion.md)와 [검색엔진 등록 안내](docs/search-engine-registration.md)를 확인하세요.
