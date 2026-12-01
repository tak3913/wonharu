# SAIL로 최종 검증 보고서

2026년 12월 1일 · 기준 체크아웃 `08ecf71` 및 인수 시점의 Phase 5·6·6.1 작업 변경분

## 인수 및 직접 수정

- Claude가 구현한 코스 제작, 항해, 커뮤니티, 운영 관리, 회원 기능을 유지하고 실제 Express 앱을 격리된 DB에 연결해 검증했다.
- 공식 표기 **SAIL로**와 한글명 **세일로**를 공통 설정에 넣었다. 로고는 첨부 이미지에서 워드마크, A 안의 돛, 하단 물결의 형태와 비율을 눈으로 대조하며 벡터로 재제작했다. 공유 이미지는 이 로고와 기존 한강 사진을 사용해 따로 만들었다.
- 메인과 상하단 탐색, 인증 및 온보딩, 마이로그, 프로필과 계정 설정, 코스, 항해, 항해일지 PNG, 커뮤니티와 알림, 조선소, 도감, 관리자, 달력, 이용약관 및 개인정보 처리방침에 적용했다. 제목, Open Graph, JSON-LD, manifest와 파비콘도 교체했다. 기존 데이터의 기본 표시명에 한해 SAIL로 표기로 렌더링한다.
- 재현된 인증 오류를 수정했다. 기존에는 로그인 상태에서 잘못된 이메일 코드를 열어도 인증 완료 화면에 들어갈 수 있었다. 코드 교환 성공 여부와 PKCE 복구 유형에 따라 완료, 재설정, 오류 화면을 선택한다.
- 모바일 커뮤니티 계열에서 코스 탐험 탭이 활성화되던 조건을 수정했다. 320px부터 로고 로딩, 가로 너비, 모바일 필터와 키보드 건너뛰기 링크를 확인했다.

## 기능 검증

| 범위 | Chrome에서 확인한 흐름 |
| --- | --- |
| Phase 1 · 사이트/브랜드 | PC·모바일 헤더 및 푸터, 메인 문구, 지역·테마 진입과 필터, 빈 결과, 달력·공연 검색·약관·관리 페이지, 모바일 메뉴와 앱 아이콘 |
| Phase 2 · 코스 | 제작, 임시저장, 사진 업로드 및 실패 복구, 장소·경로, 비공개와 공개 전환, 반응과 저장, 달력, 공유 |
| Phase 3 · 항해 | 개인 배, 항해 시작·중단·완료, 지도 전환, GPS 거부 및 오프라인 복구, 사진 순서와 공개 권한, 항해일지 |
| Phase 4 · 커뮤니티 | 조선소 꾸미기, 도감과 업적, 피드, 팔로우와 댓글, 알림, 신고와 차단, 계정 간 공개 범위, 항해일지 PNG |
| Phase 5 · 운영 | 공식 추천 코스와 장소, 공지, 감사 이력, 관리자 권한과 제재, Kakao 링크, 회원탈퇴, 약관 |
| Phase 6 · 회원 | 비밀번호 로그인, Google PKCE 콜백, 가입 및 인증 코드, 비밀번호 재설정과 잘못된 코드, 신규·기존 회원 온보딩, 로그인 유지, 프로필·계정 설정, 재인증 후 회원탈퇴 |

Chrome Auth와 Storage는 격리된 대역으로 실행했다. DB에는 실제 마이그레이션을 적용해 비회원과 계정 간 접근 권한을 검증했다. PC·모바일은 테스트별 7~8개 너비를 검증했고, 브랜드 검사는 320px까지 확인했다.

## 테스트 결과

- `npm run build` 성공.
- `npm run test:ci` 107회 통과.
- Chrome 브랜드·Phase 1 및 Phase 2~6 시나리오 통과. `DAYLOG_SCREENSHOTS=/tmp/sailro-check node scripts/verify-sailro.js`로 브랜드 검사를 다시 실행할 수 있다. Phase 2~6 실행 명령은 `npm run verify:daylog`다.
- 운영 읽기 검증은 배포 점검 19/22, SEO 17/19를 통과했다. 실패는 이전 메인과 Auth 설정 응답, `/login` 404, 신규 제목과 공유 이미지 미반영에서 발생했다.

## 운영 연동과 출시 준비

| 항목 | 직접 확인한 결과 |
| --- | --- |
| Phase 1~6 Supabase | Phase 1 지역 조회, Phase 2 공개 코스, Phase 3 공개 항해일지, Phase 4 커뮤니티, Phase 5 운영 공지, Phase 6 회원 열 조회가 응답했다. 실제 열과 RPC로 각 단계의 적용 근거를 확인했다. 공개 코스·커뮤니티·공지 조회는 각 0건이었다. |
| Auth | 이메일과 Google 활성화, 회원가입 허용, 이메일 자동 인증 비활성화. 운영 메일 실수신과 실제 Google 계정 로그인은 승인된 검수 계정으로 확인이 필요하다. |
| Storage / RLS | 코스 이미지·항해 사진·프로필 사진 버킷 3곳은 비공개다. 비로그인으로 항해·프로필 테이블과 회원 상태 RPC 직접 호출 시 권한 오류를 확인했다. 로그인 계정 간 격리는 테스트 DB에서 검증했다. |
| 환경 및 Vercel | 로컬 Supabase URL, 공개 키 및 서버 키 설정을 확인했다. 로컬 `SITE_URL`, 지도 공급자 설정과 문의 이메일은 비어 있다. 현재 공개 도메인은 이전 코드로 응답한다. Vercel 비공개 환경변수와 실제 지도·장소 공급자 응답은 배포 후보에서 확인이 필요하다. |

- 승인 후 배포 후보에서 운영 변수와 OAuth 허용 복귀 주소를 확인하고 로그인, 메일 수신, 지도·장소 검색, 업로드를 실계정으로 점검한다.
- Supabase **Auth → Email Templates**에서 가입 확인 제목을 `[SAIL로] 이메일 주소를 인증해주세요`, 복구 제목을 `[SAIL로] 비밀번호를 재설정해주세요`로 설정할 수 있도록 HTML 두 종을 준비했다. 호스팅 설정 적용과 실제 발송은 남아 있다. [Supabase 이메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates)
- 운영 정책 및 문의처 최종 확정이 필요하다. 기존 DB 테이블과 RPC, Storage 버킷, API, 환경변수 및 저장 키를 사용한다. 이번 검증의 쓰기와 탈퇴는 격리 DB에서만 실행했다.

## 신규 로고 에셋

| 용도 | 파일 |
| --- | --- |
| 기본 SVG · 투명 PNG | [logo.svg](../../public/assets/brand/logo.svg) · [logo.png](../../public/assets/brand/logo.png) |
| 흰색 · 단색 | [logo-white.svg](../../public/assets/brand/logo-white.svg) · [logo-mono.svg](../../public/assets/brand/logo-mono.svg) |
| 돛단배 심볼 · 앱 아이콘 원본 | [symbol.svg](../../public/assets/brand/symbol.svg) · [icon.svg](../../public/assets/brand/icon.svg) |
| 모바일 앱/PWA | [192px](../../public/assets/brand/icon-192.png) · [512px](../../public/assets/brand/icon-512.png) · [Apple 180px](../../public/apple-touch-icon.png) |
| 파비콘 · SNS | [favicon.svg](../../public/favicon.svg) · [favicon.ico](../../public/favicon.ico) · [share.jpg](../../public/assets/brand/share.jpg) |

## 이번 작업의 변경 파일

- 공통 브랜드·메타데이터·화면. `public/js/brand.js`, `routes/daylog.js`, `lib/seo.js`, `lib/daylog-auth-views.js`, `lib/daylog-policies.js`, `lib/daylog-review.js`.
- 정적 페이지·스타일. `public/admin.html`, `public/auth-callback.html`, `public/calendar.html`, `public/culture-calendar.html`, `public/explore.html`, `public/css/daylog.css`, `public/css/daylog-member.css`, `public/manifest.webmanifest`.
- 사용자 흐름. `public/js/auth.js`, `public/js/daylog/app.js`, `public/js/daylog/community.js`, `public/js/daylog/editor.js`, `public/js/daylog/voyage.js`, `public/js/daylog/journal-card.js`. 브라우저 번들은 기존 빌드 명령으로 재생성했다.
- 이메일. `supabase/templates/confirmation.html`, `supabase/templates/recovery.html`.
- 검증. `scripts/verify-sailro.js`, `scripts/daylog-browser-fixture.js`, `scripts/verify-daylog-phase5.js`, `scripts/verify-daylog-phase6.js`, `scripts/verify-seo.js`, `test/seo.test.js`.
- 이미지. 위 로고 에셋, 아래 검수 스크린샷.

## PC 및 모바일 스크린샷

- 메인과 추천 코스 [PC](screenshots/desktop-home.png) · [모바일](screenshots/mobile-home.png)
- 로그인 [PC](screenshots/desktop-login.png) · [모바일](screenshots/mobile-login.png)
- 회원 [PC 프로필 메뉴](screenshots/desktop-member-menu.png) · [모바일 항해](screenshots/mobile-voyage.png)
- 커뮤니티·운영 [PC 커뮤니티](screenshots/desktop-community.png) · [PC 운영 관리](screenshots/desktop-operations.png)
- 모바일 빈 상태 [코스 탐험](screenshots/mobile-discover-empty.png)
