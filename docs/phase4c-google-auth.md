# Phase 4-C Google 로그인 연결 결과

확인일: 2026-11-11, Asia/Seoul.

코드와 로컬 검증을 완료했다. 실제 Google 인증 완료 및 관리자 등록은 외부 설정과 계정 확인이 남아 있다. 운영 DB, Google Cloud, Supabase 설정은 변경하지 않았다.

## 수정 파일

- `public/js/auth-client.js`: 공통 Supabase 클라이언트, PKCE OAuth 시작·코드 교환, 복귀 주소 검사.
- `public/auth-callback.html`, `public/js/auth-callback.js`: 성공·취소·실패 콜백 화면.
- `public/js/auth.js`: 기존 일반 로그인·회원가입의 Google 버튼을 공통 흐름에 연결.
- `public/admin.html`, `public/js/admin.js`: 관리자 Google 버튼, 세션 변경 시 권한 재확인, 로그아웃 실패 표시.
- `public/js/app.js`: OAuth 전 달력 월·검색·지역·장르·날짜·달력/찜 모달 상태를 저장하고 복원.
- `package.json`: 콜백 번들 빌드 및 시작 명령 연결.
- `public/js/auth.bundle.js`, `public/js/admin.bundle.js`, `public/js/auth-callback.bundle.js`: 재생성한 브라우저 번들.
- `test/google-auth.test.js`, `test/admin-events.test.js`: 인증 회귀 검사와 UUID 기반 RLS 확인.
- `README.md`, 이 문서: 설정 및 결과 안내.

## 인증 처리

일반 사용자와 관리자는 동일한 Supabase 프로젝트와 기본 세션 저장 키를 사용한다. Google 로그인을 시작하면 `signInWithOAuth({ provider: 'google' })`가 PKCE 인증을 준비한다. Google 인증 뒤 Supabase가 앱의 `/auth-callback.html`로 보내는 코드를 `exchangeCodeForSession()`으로 교환한다. 세션은 기존 SDK 저장소에 보존하고 자동 갱신한다.

현재 로그인 세션이 있으면 OAuth 시작을 차단하고 먼저 로그아웃하도록 안내한다. 다른 계정을 이메일 문자열로 합치거나 관리자 권한을 생성하는 코드는 없다. 기존 이메일·비밀번호 로그인, 가입, 비밀번호 재설정 UI를 유지한다. 기존 implicit 방식의 토큰이 포함된 이메일 링크도 처리하도록 클라이언트 설정을 선택한다.

복귀 주소는 같은 출처의 `/`, `/index.html`, `/admin.html`만 허용한다. 쿼리와 해시를 보존하고 탭별 `sessionStorage`에 15분 동안 저장한다. 성공 시 세션 교환 후 복귀하며, 실패 시 원래 화면으로 돌아갈 링크를 표시한다. 코드·오류 쿼리는 주소 표시줄에서 제거한다. 저장소가 지워졌거나 다른 탭에서 콜백을 열면 홈으로 복귀하거나 PKCE 검증 실패를 안내한다. 이메일 인증·비밀번호 재설정의 복귀 주소는 기존 홈 주소를 유지한다.

관리자 화면은 `getUser()`로 인증 사용자를 확인한 다음 기존 `is_seoul_event_admin()` RPC를 호출한다. DB 함수는 `auth.uid()`와 `event_admins.user_id`를 대조한다. 일반 사용자는 관리자 목록 요청 전에 차단되고, 직접 요청에도 기존 RLS가 적용된다.

## 실제 설정값

`.env`의 공개 URL·포트, Supabase 공개 설정 API, 인증 사용자 API, 대시보드 URL Configuration을 읽기 전용으로 확인했다. 비밀값은 출력하지 않았다.

| 항목 | 확인한 값 |
| --- | --- |
| Supabase 프로젝트 | `rpfdfdmlnocpfvnvsmuk`, 대시보드 이름 `duck-calender` |
| Supabase URL | `https://rpfdfdmlnocpfvnvsmuk.supabase.co` |
| Google Authorized Redirect URI | `https://rpfdfdmlnocpfvnvsmuk.supabase.co/auth/v1/callback` |
| 로컬 서버 | `.env`의 `PORT=4000`, `http://localhost:4000` |
| 앱 OAuth 콜백 | `http://localhost:4000/auth-callback.html` |
| 현재 Supabase Site URL | `http://localhost:3000` |
| 현재 Supabase Redirect URLs | 등록 없음 |
| Google 제공자 | 비활성화, `/auth/v1/settings`의 `external.google=false` |
| 이메일 제공자 | 활성화 |
| Auth 사용자 / 관리자 | 각각 0명 / 0명 |
| 지정 계정 UUID | `tak3913@gmail.com` 계정이 없어 확인 불가 |
| 운영 도메인 | 프로젝트 설정과 확인한 대시보드에 등록된 값 없음. 확인 불가 |

Google Redirect URI는 확인된 Supabase URL의 Auth 콜백 경로다. 설정 저장 전 Google 제공자 화면에 표시되는 Callback URL과도 대조해야 한다. 앱 콜백 HTML 주소와 Google에 등록하는 Supabase 콜백은 서로 다른 주소다.

## Google Cloud와 Supabase 설정하기

1. Google Cloud Console에서 사용할 프로젝트를 선택한다. Google Auth Platform에서 Branding, Audience, Data Access를 설정한다. 기본 프로필·이메일·OpenID 범위만 사용한다. 외부 앱이 Testing이면 Test users에 `tak3913@gmail.com`을 추가한다. 일반 사용자에게 제공하려면 테스트 사용자 제한과 게시 상태를 확인한다.
2. Clients에서 OAuth Client를 만들고 Application type을 **Web application**으로 선택한다.
3. Authorized JavaScript Origins에 **`http://localhost:4000`**을 등록한다. 경로나 콜백 파일명을 붙이지 않는다.
4. Authorized Redirect URIs에 **`https://rpfdfdmlnocpfvnvsmuk.supabase.co/auth/v1/callback`**을 등록한다.
5. [Supabase Sign In / Providers](https://supabase.com/dashboard/project/rpfdfdmlnocpfvnvsmuk/auth/providers)에서 Google을 연다. 발급한 Client ID와 Client Secret을 입력하고 Google 제공자를 활성화한다. Client Secret은 Google Cloud와 Supabase 대시보드에만 입력한다. 브라우저 코드나 `.env.example`에 넣지 않는다.
6. [Supabase URL Configuration](https://supabase.com/dashboard/project/rpfdfdmlnocpfvnvsmuk/auth/url-configuration)에서 로컬 개발용 Site URL을 **`http://localhost:4000`**으로 맞춘다. 현재 `3000` 값은 로컬 서버 포트와 다르다.
7. Redirect URLs에 **`http://localhost:4000/auth-callback.html`**과 기존 이메일 흐름용 **`http://localhost:4000/`**를 등록한다. OAuth 복귀 대상은 고정 콜백이므로 `/admin.html`을 따로 등록할 필요는 없다.
8. `npm start` 또는 `npm run dev`로 인증·관리자·콜백 번들을 함께 빌드한 뒤 서버를 시작한다. 일반 로그인과 회원가입, `/admin.html`에서 각각 Google 로그인을 확인한다.

운영 배포 시 실제 HTTPS 서비스 주소를 먼저 확인한다. 그 주소의 origin을 Google JavaScript Origins에 등록하고, Supabase Site URL을 운영 홈 주소로 설정한다. 같은 운영 origin의 `/auth-callback.html`과 `/`를 Redirect URLs에 정확하게 등록한다. 코드의 `location.origin`이 현재 환경의 앱 콜백을 결정한다. 같은 Supabase 프로젝트를 사용하면 Google Authorized Redirect URI는 위 Supabase 콜백을 계속 사용한다. 별도 운영 Supabase 프로젝트라면 해당 프로젝트의 실제 URL·공개 키·Google 콜백을 다시 확인한다. 운영 도메인은 확인되지 않아 예시 주소로 대체하지 않았다.

다른 포트나 `127.0.0.1`로 접속하려면 그 출처를 별도로 등록해야 한다. 인증을 시작한 브라우저와 출처에서 콜백을 완료한다.

공식 근거: [Supabase Google 로그인](https://supabase.com/docs/guides/auth/social-login/auth-google), [signInWithOAuth](https://supabase.com/docs/reference/javascript/auth-signinwithoauth), [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## 관리자 UUID 확인과 권한 등록 조건

최초 관리자 후보는 `tak3913@gmail.com` 하나다. 현재 Auth 사용자가 없어 UUID를 얻지 못했다. 대시보드 소유자 로그인은 앱의 Supabase Auth 계정 생성과 별개다.

설정 완료 후 사용자가 직접 지정 Google 계정으로 앱에 로그인한다. Supabase Authentication → Users에서 생성된 UID, 이메일 확인 상태, Google identity를 확인한다. 다음 읽기 전용 SQL로도 대조할 수 있다.

```sql
select u.id as auth_uuid, u.email, u.email_confirmed_at,
       i.provider, i.provider_id,
       exists (
         select 1 from public.event_admins a where a.user_id = u.id
       ) as registered_admin
from auth.users u
join auth.identities i on i.user_id = u.id
where lower(u.email) = 'tak3913@gmail.com'
  and i.provider = 'google';
```

결과의 **정확한 UUID를 사용자가 확인하고 등록을 승인한 뒤** 그 UUID 하나만 `event_admins.user_id`에 등록한다. 이메일 조건만으로 INSERT하거나 앱 로그인 시 자동 등록하지 않는다. 기존 이메일 계정이 있다면 Google 로그인 후 실제 UID와 identity 연결 상태를 다시 확인한다. UUID를 추정하거나 별도 사용자를 임의 생성하지 않는다.

운영 감사 SQL 적용 전에는 [기존 사전 점검](../supabase/preflight_phase4b.sql)의 모든 불리언 조건과 현재 데이터 상태를 확인한다. 조건 통과 후에만 [감사 SQL](../supabase/migrations/20261111_event_admin_audit_draft.sql)을 단일 트랜잭션으로 적용하고 [사후 점검](../supabase/postflight_phase4b.sql)을 확인한다. 이 작업에서는 전체 운영 사전 조건을 재확인하지 않아 적용하지 않았다. 관리자 등록도 계정·UUID 확인 조건을 충족하지 않아 수행하지 않았다.

## 검증 결과

관련 테스트 명령:

```sh
node --test test/google-auth.test.js test/admin-events.test.js test/public-events.test.js test/kopis.test.js test/culture.test.js
npm run build:auth
npm run build:admin
npm run build:callback
```

- 관련 테스트 **26/26 통과**, 세 번들 빌드 성공. 로컬 HTTP 소켓을 사용하는 기존 테스트는 샌드박스 네트워크 권한으로 실행되지 않아 허용된 로컬 네트워크 환경에서 재실행했다.
- OAuth 시작·기존 세션 충돌 차단·코드 교환·취소·코드 누락·교환 실패·외부 복귀 URL 차단·복귀 정보 만료를 검사했다.
- 실제 Supabase SDK와 대체 Auth HTTP 응답으로 PKCE verifier 생성·교환, 세션 조회, 로그아웃, 이메일 로그인을 검사했다. Google 동의 화면이나 실제 Google 토큰 발급을 대체한 결과다.
- 임시 PGlite DB에서 지정 이메일만 있는 사용자 차단, UUID 등록 후 관리자 허용, 다른 UUID의 비공개 데이터 접근 차단을 확인했다. 기존 감사 SQL 테스트도 통과했다.
- 390×844 모바일 브라우저에서 일반 로그인·회원가입과 관리자 Google 버튼, 입력 필드, 가로 넘침 없음을 확인했다. 취소 콜백의 오류 안내·쿼리 제거·관리자 원래 주소 복귀를 확인했다. 일반 화면에서는 2026년 12월·서울 선택 후 OAuth 시작과 취소 콜백을 거쳐 월·지역이 복원되는지 확인했다.
- 브라우저에서 Google 버튼 클릭 후 이동 안내가 표시되는 것까지 확인했다. 실제 제공자가 비활성화되어 Google 인증 완료·실제 성공 콜백은 검증하지 못했다.
- 실제 `/api/auth/config`는 HTTP 200, `Cache-Control: no-store`이며 `url`, 공개용 `anonKey`, `naverProvider`만 반환했다. 브라우저 제공 파일 11개와 서버 환경 비밀값을 비교해 비밀값 포함 0건을 확인했다.
- 기존 공개 행사 필터·노출 조건과 KOPIS·문화정보 API 회귀 테스트가 통과했다. 달력·찜의 사용자별 저장 키와 기존 데이터 구조를 유지했다. 실제 계정 전환을 거친 달력·찜 및 운영 관리자 세션 검증은 남아 있다.

## 남은 작업

Google Cloud Client 생성, Supabase Google 제공자 활성화, Site URL·Redirect URLs 수정은 사용자가 대시보드에서 완료해야 한다. 그 뒤 지정 계정의 첫 Google 로그인, UUID 대조 및 등록 승인, 실제 로그인·새로고침 세션 복원·로그아웃·일반 사용자 차단·관리자 세션 확인이 필요하다. 운영 주소가 정해지면 운영 환경에서도 반복한다.

운영 DB 감사 SQL 적용과 관리자 등록은 위 안전 조건을 충족한 다음 진행한다. 기존 데이터 삭제, 무단 권한 부여, Git 작업은 수행하지 않았다.
