# DAYLOG Phase 6: member experience and UI/UX redesign

Phase 6 rebuilds the screens inherited from the duck calendar (login, signup, member info) to the DAYLOG brand. All Phase 1–5 features and data are kept.

Status: development and isolated verification are done. **The production DB migration and deployment have not been run; both need your approval.**

## 1. What changed

| Area | Before | After |
| --- | --- | --- |
| Header | Login modal button. | Signed out: logo, search, 홈/코스 탐험/항해일지/나의 일정/코스 만들기, 로그인/회원가입. Signed in: saved, notifications, avatar menu (마이로그/나의 배/나의 일정/계정 설정/로그아웃, plus 운영 관리 for admins). |
| Login | A modal with a stray recovery field and unconfigured Kakao/Naver buttons. | `/login` split layout. Password show/hide, "로그인 유지", and only the providers that are actually connected. States for errors, unverified email (with resend), network failure and loading. Returns to `?next=`. |
| Signup | Email and password only. | `/signup`: email, password and confirmation, nickname (duplicate check), required terms and privacy consent, optional marketing, "agree all". Ends at the verification waiting screen. |
| Onboarding | None. | `/welcome`: consent (social sign-ups) → nickname, boat name and design → interests (6 themes) and up to 5 Seoul districts (skippable) → "첫 출항하기" → course discovery. Existing members never see it. |
| My log | Tabs only. | PC: profile card on the left (photo, nickname, intro, boat preview, voyage/course/follower/following counts, edit and settings buttons), quick links (나의 배, 탐험 도감, 업적, 나의 일정), and grouped activity/records menu; content on the right. Mobile order: profile → quick links → active voyage → tabs → content. Real data only. |
| Profile edit | Raw file input. Saving was immediate. | Photo preview before saving, with change, delete, save and cancel. Nickname (2–20 characters, unique), intro, profile visibility, **boat visibility (new)**, collection visibility. |
| Account settings | Email and logout only. | `/settings`. Account: email, sign-up date, password change (email accounts only, current password required), linked sign-in methods, log out of all devices. Service: interests and regions, marketing consent, 8 notification types, visibility summary, blocked users. Support: notices, FAQ, contact and policies. Account management: log out, account deletion with re-authentication. |
| Auxiliary screens | None. | Verification waiting, verification done, verification or link failure, forgot password, reset password (including the expired-link state), OAuth error, login-required notice, session-expired notice. |

Screenshots are in `screenshots/`: `before-*` is Phase 5 and `after-*` is Phase 6, at desktop 1440 and mobile 390.

- Before: `before-desktop-header`, `before-desktop-login`, `before-desktop-signup`, `before-mobile-login`, `before-desktop-my-log`, `before-mobile-my-log`, `before-desktop-profile-settings`, `before-desktop-account-modal`
- After:
  - Header: `after-desktop-header`, `after-desktop-header-menu`
  - Login and signup: `after-desktop-login`, `after-desktop-login-error`, `after-mobile-login`, `after-desktop-signup`, `after-mobile-signup`
  - Verification: `after-desktop-verify-email`, `after-desktop-email-confirmed`
  - Onboarding: `after-desktop-welcome-consent`, `after-desktop-welcome-boat`, `after-desktop-welcome-interests`, `after-desktop-welcome-launch`
  - My log and profile: `after-desktop-my-log`, `after-mobile-my-log`, `after-desktop-profile-edit`
  - Settings: `after-desktop-settings`, `after-mobile-settings`, `after-desktop-account-delete`
  - Password and errors: `after-desktop-forgot`, `after-desktop-reset-expired`, `after-desktop-auth-error`

> **UI mockup:** the request says "첨부한 UI 시안을 시각적 레퍼런스로 활용한다", but no attachment reached this session. The design therefore follows the existing DAYLOG brand: the logo, the Deep Navy/Ocean/Mist tokens, and the sailboat, dotted-route and wave assets. If you send the mockup, we can do a matching pass.

## 2. Files

New:

- `supabase/migrations/20261206_daylog_members.sql`: profile columns, nickname uniqueness, member state, onboarding, preferences, boat visibility and photo deletion functions.
- `supabase/rollback/20261206_daylog_members_rollback.sql`: rollback. In an isolated DB it matches the Phase 5 schema exactly (columns, functions, permissions, indexes and constraints).
- `routes/daylog-member.js`: `/api/daylog/member*` endpoints.
- `lib/daylog-auth-views.js`: server markup for the member screens.
- `public/js/auth-pages.js`: behaviour for login, signup, verification, password reset, onboarding and settings.
- `public/css/daylog-member.css`: header, forms, auth layout, onboarding, my log, settings, profile edit and responsive rules.
- `test/daylog-members.test.js`, `scripts/verify-daylog-phase6.js`.

Changed:

- Server: `routes/daylog.js` (header, page routes, noindex), `routes/daylog-ops.js` (deletion re-authentication), `routes/daylog-community.js` (duplicate-nickname message), `lib/supabase.js` (23505→409), `server.js` (exposes the `providers` list).
- Auth: `public/js/auth.js` (shared core plus the legacy modal), `public/js/auth-client.js` (session storage scope, `startOAuth` return path), `public/js/auth-callback.js` and `public/auth-callback.html`.
- DAYLOG app: `public/js/daylog/app.js` (my log), `community.js` (profile edit), `api.js`, `icons.js`, `public/css/daylog-tokens.css` (semantic, radius, spacing and shadow tokens).
- Tests and scripts: `scripts/daylog-browser-fixture.js` (page-based login), `scripts/verify-daylog-phase2~5.js`, `scripts/verify-deployment.js`, `scripts/daylog-test-database.js`, `test/vercel-deployment.test.js`, `package.json` (`verify:daylog` now includes phase 6).

## 3. Behaviour and security notes

- **Return paths**: `?next=` goes through `safeReturnPath`. It allows only DAYLOG screens on the same origin; external URLs, `//host`, `javascript:`, `/login`, `/signup` and `/api/*` fall back to `/` (unit and E2E tested).
- **"로그인 유지"**: when it is off, the Supabase session is stored in `sessionStorage`, so it ends when the browser closes. When it is on, the session goes to `localStorage`. Logout clears both. Signup and password reset always use `localStorage`, because the email link may open in a new tab.
- **Social login**:
  - `/api/auth/config` exposes only the providers listed in the `DAYLOG_AUTH_PROVIDERS` environment variable (default `google`). Kakao and Naver stay hidden until they are actually connected in Supabase.
  - New social sign-ups are sent to `/welcome` to give consent and set up a profile.
- **Existing members**: the migration sets `onboarded_at` for every existing `auth.users` row, so they skip onboarding. Their other data is not changed.
- **Account deletion**:
  - The server refuses deletion with 403 (`reauth: true`) unless the last real sign-in was within 15 minutes.
  - Email accounts re-enter their password before the request. Social accounts use the "다시 로그인하기" button.
- **Duplicate nicknames**: matching ignores case and surrounding spaces, and an advisory lock prevents concurrent duplicates. The default "탐험가" may repeat.
- **Forms**: `method="post"`, so the password never appears in the URL even if JS fails to load. Member screens are `noindex`. A test checks that no secret key strings appear in the bundles or HTML.
- **Accessibility**:
  - Labels are tied to inputs, and errors use `aria-invalid` and `aria-describedby`.
  - Status messages use `role=status`/`aria-live`.
  - The avatar menu supports `aria-expanded`, Esc and arrow keys.
  - Focus outlines are visible, onboarding has step indicators (`aria-current="step"`), and touch targets are at least 44px.

## 4. Verification

| Item | Result |
| --- | --- |
| `npm test` | 106/106 passed. Includes members tests (onboarding exclusion, consent, nickname uniqueness, preferences, boat visibility, photo deletion, anon rejection, return paths, form POST, reason escaping, session storage scope). |
| `npm run build` | auth, admin and callback bundles built. |
| Phase 2–5 Chrome E2E | All passed after switching to page-based login. |
| Phase 6 Chrome E2E | Passed. Covers the signed-out header, member-only redirect, wrong password, open-redirect guard, avatar menu, my log, profile edit (duplicate nickname, boat visibility), settings (preferences, notifications, password change), remember-me off and on, signup validation, consent, duplicate nickname, verification waiting and resend, unverified login, onboarding for both a new member and an existing un-onboarded member, the refusal of deletion with a stale sign-in and a successful deletion, auxiliary screens, the `otp_expired` redirect, and **no horizontal scroll at 1920/1440/1280/1024/768/430/390/375**. |
| Rollback | Matches the Phase 5 schema exactly. |
| Legacy screens | `calendar.html`, `culture-calendar.html` and `explore.html` keep the modal login, show only Google, and throw no JS errors. |

Commands to reproduce:

- `npm test`
- `npm run verify:daylog`. Set `CHROME_PATH` if Chrome is in a non-default location.

## 5. Real integrations needing approval or setup

1. **Production DB**: apply Phase 5 `20261205_daylog_operations.sql` (not yet applied), then Phase 6 `20261206_daylog_members.sql`, in that order. Each has a rollback file.
2. **Deploy to Vercel**: after the DB migration. Deploying the new code first would break `/api/daylog/member` and the boat-visibility option, which degrade gracefully (onboarding is skipped).
3. **Supabase Auth redirect URLs (recommended)**:
   - The confirmation and reset links currently land on `/`, and `auth.js` forwards them to `/auth/confirmed` or `/reset-password`, so they work with the current allow-list.
   - Adding `https://duck-calender.vercel.app/reset-password` and `/auth/confirmed` to the allow-list would allow direct landing later.
4. **Email templates (optional)**: adjust the Supabase Confirm signup and Reset password emails to DAYLOG copy.
5. **Kakao and Naver login**: not connected in production. To add them, enable the provider in Supabase and set `DAYLOG_AUTH_PROVIDERS=google,kakao,naver`. This needs keys to be issued, so it requires approval.
6. **Marketing consent**: the opt-in time is recorded in `marketing_updated_at`. Actually sending marketing email needs a separate email service (paid), which is not included.

## 6. Remaining design work

- Matching pass against the UI mockup once it is provided.
- Email template design (Supabase dashboard).
- Linking social accounts in settings: Supabase manual linking is off in production, so for now the methods are display-only.
- Notices in settings show the latest 5. A full notice page could come later.
- Dark mode is not supported (the brand tokens are already split out, so it can be extended).
