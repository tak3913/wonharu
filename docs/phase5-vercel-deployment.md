# Phase 5 Vercel 배포 및 운영 인증 연결

확인일: 2026-11-11, Asia/Seoul.

실제 서비스는 **https://duck-calender.vercel.app/** 이다. 사용자가 GitHub의 `tak3913/duck-calender`, `main`을 Vercel로 가져와 배포했다. 실제 도메인이 확인된 뒤에만 운영 OAuth 주소를 정했다. 배포 HTTP 검사 21개가 통과했다. Google 로그인은 운영 복귀 주소 설정을 수정한 뒤 성공 콜백과 세션 복원을 다시 확인해야 한다.

## 수정 파일과 배포 구조

| 파일 | 변경 |
| --- | --- |
| `vercel.json` | Express 프리셋, 빌드·설치 명령, `.html` 주소 보존, 콜백 캐시 및 Referer 차단 |
| `.vercelignore` | 환경 파일·수집 CLI·SQL·로컬 실행 데이터·문서·테스트를 CLI 업로드에서 제외 |
| `.gitignore` | `.vercel/` 및 `.env.*` 제외. `.env.example`은 유지 |
| `package.json`, `package-lock.json` | Node `24.x`, 공통 `build`, 기존 시작 명령 재사용, `verify:deployment` 명령 |
| `.env.example` | Vercel 필수·선택·수집 전용 환경변수 구분 |
| `scripts/verify-deployment.js` | 지정 서비스 origin의 화면·번들·공개 API·내부 파일 차단을 읽기 전용 검사 |
| `test/vercel-deployment.test.js` | 실제 Express HTTP 경로와 비밀 키 오설정 차단 검사 |
| `test/google-auth.test.js` | HTTPS 출처의 OAuth 콜백·관리자 복귀 검사 추가 |
| `README.md`, 이 문서 | 배포 및 운영 인증 안내 |

인증 번들 세 개는 공통 빌드로 다시 생성했다. 실제 배포된 `auth.bundle.js`, `admin.bundle.js`, `auth-callback.bundle.js`는 로컬 빌드와 바이트 단위로 일치했다.

기존 `server.js`가 Express 앱을 기본 내보내므로 Vercel이 직접 진입점으로 사용한다. 로컬 직접 실행 시에만 기존 `app.listen()`이 동작한다. 별도 `api/index.js`, 전체 경로 rewrite, 서버 재작성은 추가하지 않았다. 기존 `/api/shows`, `/api/exhibitions`, `/api/events`, `/api/regions`, `/api/auth/config` 경로를 유지했다.

Vercel에서는 `public/`을 CDN으로 제공한다. 로컬 Express의 `express.static()`도 유지했다. 지역 API에서 읽는 `data/metropolitan-legal-dong-20260630.json`은 배포에 필요하므로 제외하지 않았다. 운영 `/api/regions` 응답으로 파일 포함을 확인했다. 수집 CLI와 자동 스케줄러를 웹 서버에 연결하지 않았다.

## Vercel 설정

사용자 제공 New Project 화면에서 팀 `Jang`, 프로젝트명 `duck-calender`, Root Directory `./`, Express 프리셋을 확인했다.

| 항목 | 설정 |
| --- | --- |
| Root Directory | `./` |
| Application Preset | `Express`, `vercel.json`에서 지정 |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | Express 프리셋 기본값 유지. 정적 사이트용 `public`으로 덮어쓰지 않음 |
| Node | `package.json`의 `24.x`, 로컬 검증 환경과 고정 |
| 실행 진입점 | `server.js`의 기본 내보내기 |
| 정적 파일 | `public/` |
| 자동 수집·Cron | 설정 없음 |

`npm run build`는 일반 인증·관리자·OAuth 콜백 번들을 생성한다. `npm start`와 `npm run dev`는 이 빌드 후 기존 Node 서버를 실행한다. Vercel 요청마다 빌드하거나 수집 명령을 실행하지 않는다.

Vercel Functions는 상시 실행되는 단일 서버가 아니므로 프로세스 메모리와 로컬 파일을 영구 저장소로 사용하면 안 된다. 현재 웹 요청은 외부 API·Supabase를 조회하며, 달력과 찜은 기존 브라우저 저장소를 사용한다. 서버 구조나 DB 스키마를 변경하지 않았다.

## 환경변수

Vercel Project → Settings → Environment Variables에서 설정한다. 값을 바꾸면 새 배포에 반영해야 한다. 실제 키 값은 이 문서와 코드에 기록하지 않는다.

| 이름 | 필요 여부 | 용도 |
| --- | --- | --- |
| `KOPIS_API_KEY` | 필수 | 공연 목록·상세를 서버에서 조회 |
| `CULTURE_API_KEY` | 필수 | 전시 목록·상세를 서버에서 조회 |
| `SUPABASE_URL` | 필수 | `https://rpfdfdmlnocpfvnvsmuk.supabase.co` |
| `SUPABASE_ANON_KEY` | 필수 | anon 또는 publishable 공개 키. service_role·secret 키 금지 |
| `NAVER_AUTH_PROVIDER` | 선택 | 기존 네이버 제공자 ID. 미설정 시 `custom:naver` |
| `SUPABASE_SERVICE_ROLE_KEY` | 선택 | 기존 서버의 게시 행사 KOPIS `canonicalId` 연결 조회에만 사용 |
| `PORT` | 로컬 전용 | 로컬 `.env`는 `4000`. Vercel에는 직접 지정하지 않음 |
| `KOPIS_INGESTION_WRITE_ENABLED` | 수집 CLI 전용 | 웹 배포에 필요 없음 |
| `KOPIS_POSTFLIGHT_CONFIRMED` | 수집 CLI 전용 | 웹 배포에 필요 없음 |
| `KOPIS_FULL_INGESTION_WRITE_ENABLED` | 수집 CLI 전용 | 웹 배포에 필요 없음 |

첫 웹 배포에는 필수 네 개만 입력해도 된다. 선택 service_role 키가 없으면 기존 공개 API는 `canonicalId=null`을 반환한다. 향후 게시 DB 행사와 외부 KOPIS 행사의 출처 중복 제거까지 유지하려면 서버의 해당 선택 설정을 별도로 검토한다. 브라우저에 키를 전달하는 방식으로 해결하지 않는다.

Google OAuth Client Secret은 **Google Cloud와 Supabase Google Provider**에만 설정한다. Vercel 웹 코드나 브라우저 환경변수로 넣지 않는다. 로컬 `.env` 전체 가져오기로 수집 전용 설정까지 옮길 필요는 없다.

## 운영 Google OAuth 설정

다음은 실제 서비스 도메인으로 확정한 값이다.

| 설정 위치 | 값 |
| --- | --- |
| Google Cloud → Authorized JavaScript Origins | `https://duck-calender.vercel.app` |
| Google Cloud → Authorized Redirect URIs | `https://rpfdfdmlnocpfvnvsmuk.supabase.co/auth/v1/callback` |
| Supabase → Site URL | `https://duck-calender.vercel.app` |
| Supabase → Redirect URLs | `https://duck-calender.vercel.app/auth-callback.html` |
| Supabase → Redirect URLs, 기존 이메일 인증용 | `https://duck-calender.vercel.app/` |

Supabase에는 앱의 콜백을, Google에는 Supabase Auth 콜백을 등록한다. 두 주소를 바꾸어 입력하지 않는다.

1. [Supabase URL Configuration](https://supabase.com/dashboard/project/rpfdfdmlnocpfvnvsmuk/auth/url-configuration)을 연다.
2. Site URL을 위 운영 주소로 바꾸고 **Save changes**를 누른다.
3. Redirect URLs → **Add URL**에서 콜백과 운영 홈 주소를 각각 추가한다.
4. Google Cloud Console → **Google 인증 플랫폼 → 클라이언트 → 사용 중인 웹 애플리케이션 클라이언트**를 연다.
5. **승인된 JavaScript 원본**에 위 운영 origin을 추가한다.
6. **승인된 리디렉션 URI**가 위 Supabase 콜백과 일치하는지 확인하고 저장한다.

기존 로컬 테스트를 계속하려면 Supabase Redirect URLs에 `http://localhost:4000/auth-callback.html`, `http://localhost:4000/`를 함께 유지한다. Google JavaScript Origins에도 로컬 origin을 별도로 둘 수 있다. 운영 Site URL을 로컬 주소로 되돌리지 않는다. Preview 배포는 별도 출처라서 인증 세션이 공유되지 않는다. 실제 확인한 Preview 주소만 추가하며 임의 와일드카드 도메인은 등록하지 않았다.

운영 공개 설정 API에서 Google·Email 제공자 모두 활성화된 것을 확인했다. 다만 첫 운영 Google 로그인 시도가 인증 뒤 `localhost:4000`으로 돌아가 실패했다. 운영 콜백이 허용 목록과 맞지 않을 때 Site URL로 복귀하는 설정 문제에 해당한다. 설정 저장 뒤 운영 사이트에서 새로 로그인을 시작해야 한다. 실패한 인증 코드를 복사해 재사용하지 않는다.

## 실제 배포 검증

읽기 전용 검증 명령:

```sh
npm run verify:deployment -- https://duck-calender.vercel.app 2026-11
```

**21/21 통과**했다. 검사는 GET 공개 조회만 수행하며 계정·관리자·행사를 생성하거나 변경하지 않는다.

| 검증 | 결과 |
| --- | --- |
| 메인 `/` | HTTP 200, 기존 UI HTML |
| `/admin.html` | HTTP 200, Google 버튼 포함 |
| `/auth-callback.html` | HTTP 200, `.html` 주소 그대로 접근 |
| 인증·관리자·콜백 번들 3개 | HTTP 200, JavaScript 응답 |
| `/api/auth/config` | HTTP 200, 공개 필드만 제공, `Cache-Control: no-store` |
| `/api/shows?month=2026-11` | HTTP 200, 첫 페이지 공연 30개 |
| `/api/exhibitions?month=2026-11` | HTTP 200, 첫 페이지 전시 30개 |
| `/api/events?month=2026-11` | HTTP 200, 공개 DB 행사 0개 |
| `/api/regions` | HTTP 200, 지역 데이터 배열 |
| 잘못된 월 3개 API | 각각 HTTP 400, JSON 오류 |
| 알 수 없는 `/api/not-found` | HTTP 404, JSON 오류 |
| `.env`, `.env.local`, `server.js`, `package.json`, SQL, 수집 CLI | 각각 HTTP 404 |

콜백 응답의 `Cache-Control: no-store`, `Referrer-Policy: no-referrer`를 추가 확인했다. 실제 배포된 인증 번들 세 개에 로컬 환경의 서버 비밀값이 포함되지 않은 것도 확인했다. 인증 설정 API는 `url`, 공개용 `anonKey`, `naverProvider`만 반환한다.

Supabase 익명 `is_seoul_event_admin()`은 HTTP 200과 `false`를 반환했고, 비공개 `event_sources` 조회는 HTTP 401로 차단됐다. 운영 관리자 화면의 비로그인 상태에서 로그인 화면이 보이고 작업 영역이 숨겨지는지 확인했다. DB RLS와 UUID 검사 코드는 변경하지 않았다.

390px 운영 로그인 화면에서 이메일·Google·회원가입 UI와 가로 넘침 없음을 확인했다. 관리자 화면도 데스크톱·390px에서 확인했다. Google 로그인 완료 후 사용자별 달력·찜, 실제 비관리자 인증 세션과 관리자 세션은 운영 콜백 설정 수정 후 검증해야 한다. 로컬과 운영은 origin이 달라 기존 로컬 브라우저 일정·찜이 자동 이전되지 않는다.

## 자동 테스트

```sh
npm run build
node --test test/vercel-deployment.test.js test/google-auth.test.js test/admin-events.test.js test/public-events.test.js test/kopis.test.js test/culture.test.js
```

공통 빌드가 통과했다. 관련 테스트는 기존 28개와 HTTPS OAuth 검사 1개가 통과했다. 로컬 HTTP 소켓을 사용하는 테스트는 샌드박스의 `EPERM` 후 허용된 네트워크 환경에서 재실행했다. 외부 제공자를 대체한 실제 Express HTTP 검사에서는 21개 경로를 확인하고, secret·service_role 키를 공개 키에 잘못 넣었을 때 HTTP 503으로 차단하는 동작을 검사했다.

실제 Supabase SDK 테스트는 PKCE verifier와 코드 교환·세션 조회·로그아웃·이메일 로그인을 확인한다. 임시 PGlite에서는 UUID 등록 전 차단·등록 후 허용·다른 UUID 차단을 확인했다. 이는 실제 운영 Google 인증 후 새로고침 세션 복원을 대체하는 검증은 아니다.

## 남은 확인

- Supabase 운영 Site URL·Redirect URLs 및 Google Cloud origin 저장 확인.
- 운영 Google 로그인 성공, 콜백 코드 교환과 원래 화면 복귀.
- 새로고침 및 메인↔관리자 이동 시 세션 복원, 로그아웃.
- 실제 일반 사용자 관리자 차단 및 승인된 관리자 UUID의 접근 확인. 권한 자동 부여 없음.

운영 행사·권한·감사 SQL 데이터를 직접 변경하지 않았다. CLI 수집, Cron, Git commit·push·branch 작업은 수행하지 않았다. Google 로그인 자체가 만드는 Auth 세션·사용자 기록은 애플리케이션 인증 흐름에 속한다.

공식 근거: [Vercel Express 배포](https://vercel.com/docs/frameworks/backend/express), [Vercel 프로젝트 설정](https://vercel.com/docs/project-configuration/vercel-json), [지원 Node 버전](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [Supabase Google 로그인](https://supabase.com/docs/guides/auth/social-login/auth-google), [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
