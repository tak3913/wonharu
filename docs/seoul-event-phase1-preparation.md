# 서울 행사 DB 마이그레이션 준비 결과

작성일: 2026-11-09, 사전 조회 결과 반영: 2026-11-10. 이 문서는 **적용 전 검토용**이다. Supabase DB에는 마이그레이션 SQL을 실행하지 않았고 기존 테이블·데이터·화면·API 라우트를 변경하지 않았다.

## 실제 DB 확인 범위

`.env`에 `SUPABASE_URL`과 `SUPABASE_ANON_KEY`가 설정돼 있다. 읽기 전용 PostgREST 요청에서 `shows`, `schedules`, `reviews`와 새 테이블 후보 7개의 `select=id&limit=0`이 모두 HTTP 404 `PGRST205`였다. 따라서 현재 Data API는 이 이름의 테이블을 찾지 못한다. 이는 **물리적 테이블 부재나 데이터 0건을 증명하지 않는다**. 이전 SQL Editor의 `Success. No rows returned`도 실행한 SQL과 결과 표가 없으면 판정할 수 없다.

2026-11-10 사용자가 [읽기 전용 사전 조회 SQL](../supabase/preflight_seoul_events.sql)의 첫 번째 결과 화면을 제공했다. `public.shows`, `public.schedules`, `public.reviews`와 신규 후보 `events`, `event_occurrences`, `venues`, `event_sources`, `event_submissions`, `ingestion_runs`, `event_admins` 모두 `exists_in_public = false`, `exact_row_count = NULL`이었다. 따라서 **조회한 프로젝트의 `public` 스키마에는 이 10개 테이블이 없다**. `NULL`은 0건이 아니라 테이블이 없어 행 수를 셀 수 없다는 뜻이다. 다른 스키마의 객체나 별도 프로젝트 상태는 이 결과의 범위 밖이다.

기존 테이블이 없으므로 그 테이블의 열·제약·RLS·정책과 데이터 백업 대상도 없다. 사용자가 사전 조회 SQL의 **4번 함수 조회**도 실행했고 `Success. No rows returned`를 확인했다. 따라서 조회한 프로젝트의 `public` 스키마에는 `is_seoul_event_admin`, `set_seoul_event_updated_at` 함수도 없으며, 현재 확인된 테이블·함수 이름 충돌은 없다.

## 작성한 SQL과 영향 범위

[신규 마이그레이션](../supabase/migrations/20261109_seoul_events.sql)은 트랜잭션 안에서 다음만 생성한다.

| 테이블 | 주 관계와 용도 |
| --- | --- |
| `venues` | 서울 25개 자치구와 주소가 일치하는 장소. 좌표와 위치 검증 상태 보유. |
| `events` | UUID 내부 행사 ID, 네 카테고리, 공개·운영 상태, 기간, 유형별 `details`, `venue_id` → `venues.id`. |
| `event_occurrences` | `event_id` → `events.id`. 실제 확인된 일자·시각과 회차별 상태. 날짜만 확정된 회차도 표현 가능. |
| `event_sources` | `event_id` → `events.id`. `(provider, external_id)` 유일 제약으로 같은 공급자의 재수집 중복 방지. 여러 출처가 한 행사에 연결 가능. |
| `event_submissions` | 등록·변경·취소 신청, 검수 상태와 `auth.users` 등록자·검수자. 선택적 `event_id` → `events.id`. |
| `ingestion_runs` | 공급자별 수집 시작·종료·결과·건수·오류 요약. |
| `event_admins` | `auth.users.id`에 연결된 별도 관리자 명부. 사용자 자신의 권한 부여 금지. |

추가로 관리자 판별 함수, `updated_at` 갱신 함수와 트리거, 조회·유일성 인덱스, RLS 정책과 역할별 GRANT를 만든다. `shows`, `schedules`, `reviews`, `auth.users` 데이터는 수정·삭제하지 않는다. 새 테이블과 함수 이름이 이미 있으면 `CREATE`가 실패하며 트랜잭션 전체가 취소된다. 실행 전 사전 조회로 충돌을 확인해야 한다. 마이그레이션은 신규 스키마만 만든다. 관리자 계정 등록, 데이터 수집, 기존 일정 이전은 수행하지 않는다.

## 권한 설계

- 익명·일반 사용자: `published` 행사와 연결된 장소·회차만 조회. 출처·수집 로그와 다른 사람의 신청은 조회 불가.
- 일반 로그인 사용자: 본인 명의의 `pending` 신청 작성·조회. 승인 상태 수정 불가.
- 관리자: `event_admins`에 서버 또는 SQL Editor의 신뢰된 운영자가 등록한 계정만 행사·장소·회차·출처를 관리하고 신청을 검수. 클라이언트에는 `event_admins` 쓰기 권한이 없다.
- 수집 서버: 운영 환경에서만 보관하는 Supabase 서버 비밀 키로 저장. 현재 프로젝트에는 서버 비밀 키가 설정되지 않았으므로 수집 쓰기 코드는 연결하지 않았다.

`auth.uid()`와 `security definer` 함수를 사용한 정책은 Supabase의 [RLS 문서](https://supabase.com/docs/guides/database/postgres/row-level-security)를 따른다. DB 적용 뒤 익명·일반 사용자·관리자 계정으로 허용/차단을 실제 검증해야 한다. SQL을 아직 적용하지 않았으므로 현재 RLS 동작은 `확인 불가`다.

## 기존 API 데이터 매핑 준비

[순수 매핑 함수](../lib/seoul-event-mapping.js)는 `lib/kopis.js`와 `lib/culture.js`의 기존 응답을 입력으로 받고, DB에 쓰지 않는다. KOPIS ID `PF...`와 문화정보 ID `culture:<seq>`를 `event_sources`의 공급자·외부 ID로 분리한다. 서울 주소와 자치구가 별도로 검증된 경우만 수집 후보로 인정하고 항상 `draft`로 만든다. 기간만 있거나 자유 서술 일정만 있으면 `event_occurrences`를 생성하지 않는다. 날짜가 없으면 `null`로 둔다.

KOPIS 공연은 장소가 실내인지 거리인지 별도 확인해야 분류한다. 현재 문화정보 조회는 전시 전용(`realmCode=D000`)이므로 네 카테고리 중 어디에도 자동 저장하지 않는다. 축제형 문화정보 입력에 대한 매핑 경로는 준비했지만, 그 데이터를 제공하는 조회 경로는 아직 없다. 플리마켓과 거리 공연의 별도 공급자도 아직 없다. 다른 공급자끼리 같은 행사를 자동 병합하지 않고 관리자 검토를 거쳐 하나의 `events` 행에 여러 `event_sources`를 연결하도록 설계했다.

현재 `routes/shows.js`, `routes/exhibitions.js`, `public/js/app.js`는 수정하지 않았다. 공연·전시 조회와 달력은 계속 기존 API·브라우저 저장 방식으로 동작한다.

## 검증과 다음 단계

`npm test` 15개 통과(기존 10개와 새 매핑 5개). SQL은 실제 DB에서 실행하거나 검증하지 않았다. 관리자 계정 부트스트랩, 서울 장소 주소 확보, 공급자 저장·재배포 조건, 수집 서버 인증, 회차의 실제 제공 범위가 남아 있다.

적용 순서: **사전 조회 결과 확인 → 충돌·기존 데이터 영향 평가 및 필요한 백업 → 마이그레이션 SQL과 영향 범위 검토·승인 → 실제 DB 적용 → RLS 계정별 검증 → 수집 구현 및 멱등성 검증**. 현재 단계는 사전 조회 파일과 마이그레이션 파일·매핑 코드 작성까지만 완료했다.
