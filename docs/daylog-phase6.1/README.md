# DAYLOG Phase 6.1: production DB integration and UI review setup (2026-12-01)

Phase 6.1 adds no new features. It connects Phase 5 and 6 to the real Supabase and prepares an environment for reviewing every screen.

## 1. Starting state

| Item | Result |
| --- | --- |
| Production DB (project `rpfdfdmlnocpfvnvsmuk`, Free, PG 17.11) | Phase 1–4 applied. Phase 5 and 6 not applied (`daylog_spots` missing, `explorer_profiles.onboarded_at` missing). |
| Data | Auth users 1 (Google), admins 1, events/venues/event_sources 43 each, DAYLOG courses 0, explorer profiles 1, boats 1. Storage: 3 buckets (all private), 0 files. |
| Git | Last commit `08ecf71 데이로그로 수정 2차`. Phase 2–6 work is uncommitted (as requested, nothing was committed or pushed). |
| Deployment | `duck-calender.vercel.app` runs Phase 4 code. Not redeployed. |
| Tests | 107/107 (one design-review test added) and Phase 2–6 Chrome E2E all passed. |

## 2. Backup

- **File**: `backups/daylog-prod-backup-20261201.json`
  - About 513 KB; SHA-256 starts with `18757b0b`.
  - Protections: file mode `600`. `backups/` is in `.gitignore` and `.vercelignore`.
  - **Contains personal data (one user's email, metadata and Auth identity). Never commit or share it.**
  - The original download is still in `~/Downloads`. Deleting it there is recommended.
- **How it was made**: Supabase Free has no automatic backups, and this session cannot reach the DB directly (CLI and direct connections are blocked). Read-only queries were run in the dashboard SQL editor and the results saved as JSON.
- **Contents**:
  - Every row of all 44 public tables (320 rows, including the events and performance data).
  - `auth.users` and `auth.identities`.
  - `storage.buckets` and `storage.objects` (0 files).
  - Schema: 74 function definitions with permissions, columns, constraints, indexes, 39 RLS policies (public and storage), 27 triggers, table permissions and RLS state, extensions.
- **Restore test**: `npm run backup:verify -- backups/daylog-prod-backup-20261201.json --migrate`
  1. Rebuilt the production schema and data in an in-memory PostgreSQL from the backup. **Data: identical to the backup.**
  2. Applied the Phase 5 and 6 SQL on top of the real data. Users 1, admins 1, events 43, venues 43 and boats 1 were kept, and the existing user was excluded from onboarding.
  3. Ran both rollbacks. **Schema and data: identical to the backup.**
- **Data-only restore SQL**: `backups/daylog-prod-data-restore-20261201.sql`, generated with `--sql`.
- **Limits**:
  - Auth password hashes and sessions are not part of a full restore (the current user is a Google login, so there is no password).
  - Restoring Auth users needs Supabase support or the CLI (`supabase db dump`, which requires the DB password and should be run by you).
  - The data restore SQL uses `session_replication_role`. If the SQL editor refuses it, insert tables in foreign-key order.

## 3. Phase 5 and 6 SQL: applied with approval (2026-12-01)

Applied in this order, with file hashes checked first:

1. `20261205_daylog_operations.sql` (sha256 starts with `bd9d7ec6`)
2. `20261206_daylog_members.sql` (sha256 starts with `f19f601a`)

The Supabase "potential issues" warning was answered with "run without RLS", so the SQL ran exactly as written. The migration enables RLS on every new table itself.

Verification after applying:

| Check | Result |
| --- | --- |
| Public tables / functions | 49 / 114 |
| Tables without RLS | 0 |
| Auth users / admins (matched to users) | 1 / 1 |
| Events / venues / event_sources | 43 / 43 / 43 |
| Explorer profiles / not onboarded / users without a profile | 1 / 0 / 0 |
| Boats / boat items / courses / regions / settings | 1 / 10 / 0 / 40 / 2 |
| Permissions | anon: `daylog_member_state` no, `daylog_nickname_available` yes; authenticated: `daylog_member_state` yes |
| Deployed site (Phase 4 code) | `/api/daylog/courses`, `/community/feed`, `/options` and `/api/events` all return 200 |

Rollback, if ever needed: in the SQL editor, run `supabase/rollback/20261206_daylog_members_rollback.sql`, then `20261205_daylog_operations_rollback.sql`.

## 4. Local environments

### A. Real Supabase (production DB)

Run on your Mac in the project folder:

```bash
npm run dev            # → http://localhost:4000
```

- Uses the existing `.env` keys (`PORT=4000`).
- Auth redirects for `http://localhost:4000/` and `/auth-callback.html` are already allowed, so email verification and Google login return to localhost.
- **This is the production DB.**
  - Anything you sign up or create in review is stored for real.
  - To separate test accounts, mark them as "test account" in Users on `/operations`. Their courses and journals then stay out of public lists and statistics.
  - Delete test data in the admin screen or ask me to.
- The design review page is off here by default. To see the screen link list, run `DAYLOG_DESIGN_REVIEW=1 npm run dev` and open http://localhost:4000/design-review. Account switching is disabled on the real Auth, so log in directly.
- **Network note**: this session's local shell cannot reach Supabase, so this command must be run by you on your Mac.

### B. Isolated design review (recommended: safe and covers every state)

```bash
npm run review         # → http://127.0.0.1:4100/design-review
```

- The real DAYLOG app on an in-memory DB with a fake Auth/Storage. **It never connects to the production DB**, and all data disappears when the process stops.
- Open it as `127.0.0.1` (the fake Supabase address must match).
- Review accounts:

| Account | State |
| --- | --- |
| 일반 회원 · 물결 (`voyager2@example.test`) | Completed voyage, public journal, voyage in progress, schedule, likes and bookmarks, comment received |
| 관리자 · 소금 (`voyager1@example.test`) | 2 published courses (1 official recommendation) and a draft, notifications, operations admin |
| 기록 없는 회원 · 하루 (`voyager3@example.test`) | Onboarding done, no records |
| 신규 회원 (`new-member@review.test`) | Before onboarding (shows the first-voyage screen) |

- Screen states: buttons for "정상" (normal), "로딩" (every DAYLOG API delayed 4 seconds) and "오류" (every DAYLOG API returns 503). Set by a cookie in this browser only.
- Safety:
  - `/design-review` responds only when `DAYLOG_DESIGN_REVIEW=1`, and never on Vercel or with `NODE_ENV=production` (unit test checks that it is 404 by default).
  - Account switching uses the fixed review password, which only the fake Auth accepts. The real Supabase rejects it.

## 5. Screenshots

- **Location**: `docs/daylog-phase6.1/screenshots/`. 35 screens × PC 1440 and mobile 390 = 71 files, taken before any design change.
- Filenames are `desktop-*.png` and `mobile-*.png` (full pages).

| Group | Screens |
| --- | --- |
| Navigation | `nav-signed-out`, `nav-signed-in`, `desktop-nav-member-menu` |
| Main | `home` (signed out), `home-member`, `discover`, `course-detail`, `course-create` |
| Members | `login`, `signup`, `verify-email`, `email-confirmed`, `auth-error`, `forgot-password`, `reset-password-expired`, `welcome`, `my-log`, `my-log-empty`, `my-log-voyages`, `profile-edit`, `settings` |
| Voyage | `voyage-active`, `voyage-completed`, `voyage-journal-edit`, `journal-public`, `shipyard`, `collection`, `achievements` |
| Other | `community`, `explorer`, `notifications`, `calendar`, `operations`, `reports`, `admin-legacy`, `design-review` |

- **Capture conditions**: taken in the isolated review environment, with external CDNs blocked (Pretendard installed locally). So:
  - The map tile background is empty.
  - The Pretendard font on the real site may differ by a pixel or so.
- **Retake**: `npm run capture:screens` (needs Playwright and Chromium).

## 6. Other checks

| Item | Status | What to do |
| --- | --- | --- |
| Google login | Enabled in Supabase. Redirects allowed: production and localhost:4000 (`/`, `/auth-callback.html`). | None. The Google Cloud OAuth client must list the Supabase callback (`https://rpfdfdmlnocpfvnvsmuk.supabase.co/auth/v1/callback`); it already does, since login works today. |
| Email verification and password reset | "Confirm email" is on. Links return to `/` and are forwarded to `/auth/confirmed` or `/reset-password`. | Optional: add `/reset-password` and `/auth/confirmed` to the redirect URLs. Email templates are still the Supabase defaults (DAYLOG wording recommended). The Free plan's built-in mailer has a low hourly limit; launch needs custom SMTP (a paid or external service, so approval needed). |
| Existing users skip onboarding | Confirmed in production: 0 not onboarded. | — |
| Profile photo permissions | `daylog-explorer-avatars` is private. Photos are served only through the server's permission check. Deleting a photo also removes its Storage file. | Real upload and delete have only been checked in the isolated environment. Try it once at localhost:4000. |
| Supabase Storage | 3 buckets, private, policies included in the backup. | — |
| Kakao Map / VWorld keys | Not set. Without keys the site uses Kakao Map **external links** and straight-line paths. | Kakao Developers app → JavaScript key, allowed domains `duck-calender.vercel.app` and `localhost:4000` → `DAYLOG_KAKAO_JS_KEY`. VWorld (vworld.kr) API key with the service domain registered → `DAYLOG_VWORLD_KEY`, `DAYLOG_VWORLD_DOMAIN`. Signups and key issuing need your approval. |
| CI file | `.github/workflows/ci.yml` (phase 6 E2E added). Copy: `docs/daylog-phase5/github-workflow/ci.yml`. | Writing `.github` is blocked from this session, so copy the file to `.github/workflows/ci.yml` yourself. |
| Vercel environment variables | Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`, `KOPIS_API_KEY`, `CULTURE_API_KEY`. Optional: `DAYLOG_AUTH_PROVIDERS` (default `google`), `DAYLOG_CONTACT_EMAIL`, `DAYLOG_KAKAO_JS_KEY`, `DAYLOG_VWORLD_KEY`, `DAYLOG_VWORLD_DOMAIN`, `DAYLOG_MAP_TILE_URL`, `TOUR_API_KEY`, `SEOUL_OPEN_API_KEY`. | **Never** set `DAYLOG_DESIGN_REVIEW`, and do not set `DAYLOG_DEMO=1` in production. |

## 7. Items needing your approval or action

1. **Deploy to Vercel**: production now has the Phase 5 and 6 DB, so the Phase 6 code can be deployed. Not done yet.
2. Move `.github/workflows/ci.yml` into place (blocked from this session).
3. Kakao and VWorld keys, custom SMTP, Kakao and Naver login (signups, keys, possible cost).
4. Delete the backup copy in `~/Downloads`. The project `backups/` copy is enough.
5. Committing the uncommitted Phase 2–6 changes (Git).

## 8. Remaining issues

- Map tiles and fonts are blocked in the screenshots (capture environment only).
- The calendar (`/calendar`) and old event admin (`/admin.html`) still use the duck-calendar look, not the DAYLOG redesign. Review targets.
- Reports (`/community/reports`) and operations are admin pages, so their mobile layout is simple.
- With no Storage files in production, real photo uploads still need checking at localhost:4000.

## 9. Files

New:

- `scripts/restore-daylog-backup.js` (backup restore and migration test)
- `scripts/daylog-review-server.js` (isolated review server)
- `scripts/capture-daylog-screens.js` (full screenshot capture)
- `lib/daylog-review.js`, `public/js/design-review.js` (`/design-review`)
- `docs/daylog-phase6.1/`

Changed:

- `scripts/daylog-browser-fixture.js`: extracted `startDaylogBackend` for reuse, added review accounts and API states, and the admin check now queries the real DB.
- `routes/daylog.js`: `/design-review` route.
- `public/js/daylog/app.js`, `public/js/auth.js` (+bundle): the review page is excluded from data loading and the onboarding gate.
- `public/css/daylog-member.css`: review page styles.
- `test/daylog-members.test.js`: review page disabled by default.
- `package.json`: `review`, `capture:screens` and `backup:verify` scripts.
- `.gitignore`, `.vercelignore`: exclude `backups/`.
