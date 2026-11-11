# Phase 3-C1 — KOPIS 수도권 시험 수집 사전 점검

작성일: 2026-11-10. **이 단계에서 KOPIS 실데이터 조회·수집, 운영 Supabase 쓰기, SQL 적용을 하지 않았다.** 운영 DB 사후 점검 14/14 통과는 사용자가 전달한 결과이며, 이 작업에서 운영 DB에 직접 접속하여 재확인한 결과는 아니다.

## 1. 카테고리 구조 제안

| 의미 | 저장 위치 | 제안 값·근거 |
| --- | --- | --- |
| 행사 카테고리 | `events.category` | KOPIS 신규 공연은 `performance`. 기존 `festival`, `flea_market`, `street_performance`, `indoor_performance`는 그대로 허용하고 기존 행은 수정하지 않는다. |
| 공연 형태 | `events.details.performance_form` | `indoor`, `outdoor`, `street`, `unknown`. KOPIS 공연 목록의 장르나 공연시설명만으로 판단하지 않는다. 별도 근거가 없으면 `unknown`. |
| 공연 장르 | `events.details.genre` | KOPIS `genrenm` 원문을 보관한다. 뮤지컬·연극·클래식 등의 표준 분류는 별도 근거와 매핑을 마련한 후 추가한다. |

이 구조는 **행사 종류, 개최 형태, 장르를 다른 축**으로 취급한다. 예를 들어 `category=performance`, `performance_form=unknown`, `genre=연극`은 유효하다. 실제 회차는 `event_occurrences`에 만들지 않으며 KOPIS 시작·종료일은 `events.start_date/end_date`에 기간으로만 둔다.

검토용 [카테고리 SQL 초안](../supabase/migrations/20261110_performance_category_draft.sql)은 `events_category_check`에 `performance`를 추가하고, 새 일반 공연에만 `performance_form`의 명시적 값 또는 `unknown`을 요구한다. 컬럼이나 데이터를 추가·변경하지 않으며 기존 네 카테고리와 RLS 정책을 유지한다. 적용 시 `events`의 CHECK 교체·검증으로 짧은 테이블 잠금과 검사가 발생할 수 있다. 현재 0건은 사용자 보고 기준이므로 적용 직전에 재확인해야 한다. 이 SQL은 **미적용**이다.

현재 [매핑 코드](../lib/ingestion/kopis-mapping.js)는 공연시설 ID별 분류 근거가 없으면 `unverified_category`로 검토 대기시킨다. 카테고리 SQL만 적용해도 수집기가 자동으로 `performance`를 만들지는 않는다. SQL 승인 뒤 매핑 코드를 일반 공연 기본값 `performance`/`unknown`으로 바꾸고, 분류 근거가 있을 때만 형태를 확정해야 한다. 기존 [RPC SQL 초안](../supabase/migrations/20261110_kopis_ingestion_rpc.sql)은 새로운 값도 허용하도록 준비했지만 운영 DB에 적용되지 않았다.

현재 [홈 UI](../public/index.html)의 네 카테고리 타일은 정적인 준비 중 안내이며, [화면 스크립트](../public/js/app.js)는 KOPIS·문화정보 공개 API를 직접 조회한다. 따라서 이번 SQL 초안은 현재 화면과 개인 달력·찜·로그인에 즉시 영향을 주지 않는다. 향후 DB 공개 조회 연결 시 일반 `performance` 필터·표시를 추가하고 기존 실내/거리 분류를 그대로 보여줘야 한다. 기존 공연을 임의로 실내/거리로 재분류하지 않는다.

## 2. RPC 보안 검토

대상: [KOPIS 수집 RPC SQL 초안](../supabase/migrations/20261110_kopis_ingestion_rpc.sql). 이전 Phase 3-B 초안은 **아직 운영 DB에 적용되지 않았다**. 이번에 파일을 수정했으므로 적용 승인 시 수정된 파일 전체를 다시 검토해야 한다.

| 항목 | 확인·조치 | 남는 한계 |
| --- | --- | --- |
| 권한 주체 | `SECURITY INVOKER`, 빈 `search_path`, 관계·함수의 스키마 지정. 호출 조건은 `current_user = 'service_role'`만 인정하도록 강화했다. | `service_role` 자체가 넓은 권한을 가지므로 키 보관이 핵심이다. |
| EXECUTE 권한 | 한 트랜잭션 안에서 `PUBLIC`, `anon`, `authenticated` 권한을 회수하고 `service_role`에만 부여한다. 임시 DB에서 `has_function_privilege`로 `false/false/true` 확인. | 운영 DB의 실제 권한·기존 중복 함수는 적용 뒤 별도 확인 필요. |
| 입력 검증 | JSON 객체 유형, 허용 필드, 필수 ID 형식, `provider=kopis`, 수도권 시·도, 검증 상태, 공식 KOPIS 출처 URL, 출처 스냅샷과 입력 행사·장소의 일치 여부를 검사한다. 날짜·좌표·상태는 기존 테이블 CHECK와 형변환에서도 검사한다. | DB는 입력된 주소가 실제 주소라는 사실까지 독립적으로 증명하지 못한다. 공식 코드 대조는 서버의 지역 어댑터에 의존한다. |
| 중복·경쟁 | `event_sources(provider,external_id)`와 `venue_sources(provider,external_id)` 유일 제약, 동일 KOPIS ID별 트랜잭션 자문 잠금. | PGlite 단일 연결 테스트로 실제 병렬 호출 경쟁을 재현하지 못했다. 별도 임시 Postgres 병렬 테스트가 필요하다. |
| 관리자·게시 보호 | draft에서 마지막 자동 반영값과 여전히 같은 필드만 갱신한다. `published`/`archived`는 공개 필드를 자동 변경하지 않고 출처 스냅샷에 `needs_review`를 남긴다. 기존 장소 본문도 자동 덮어쓰지 않는다. | 관리자 수정과 원본 변경이 충돌하면 관리자가 검토·승인해야 한다. |
| 원자성 | 공연·장소·출처 저장은 하나의 RPC 호출/DB 트랜잭션으로 처리된다. 잘못된 날짜로 실패했을 때 신규 장소 출처도 남지 않는 것을 임시 DB에서 확인했다. | `ingestion_runs`와 항목 로그는 RPC 밖의 별도 REST 요청이다. 로그 기록 실패 또는 프로세스 종료 시 실행 상태가 `running`으로 남을 수 있어 복구 절차가 필요하다. |
| 주입·비밀정보 | 동적 SQL을 쓰지 않는다. 허용 필드 밖의 JSON 속성과 불일치 스냅샷을 거부하여 키를 별도 속성으로 저장하는 실수를 줄였다. 수집 매핑은 원본 XML 전체나 API 키를 저장하지 않는다. | 허용된 설명·기타 텍스트에 비밀값을 잘못 넣는 실수까지 DB 함수만으로 차단할 수는 없다. 서버에서 비밀값을 payload/log에 넣지 않아야 한다. 향후 UI는 원문 텍스트를 HTML로 해석하지 않아야 한다. |
| RLS 경계 | 공개 이벤트 읽기 정책과 관리자 정책은 변경하지 않는다. 익명·일반 사용자에게 RPC 실행권을 부여하지 않는다. 신규 장소는 `location_status=unverified`, 행사는 `draft`로 저장되어 공개되지 않는다. | `service_role`은 RLS를 우회할 수 있다. 서버 키가 노출되면 이 RPC 밖의 테이블 API에도 접근할 수 있으므로 브라우저·공개 라우트에 키를 전달하면 안 된다. |

Supabase 공식 문서는 [데이터베이스 함수의 호출권·invoker/definer](https://supabase.com/docs/guides/database/functions), [RLS와 서비스 키](https://supabase.com/docs/guides/database/postgres/row-level-security)를 설명한다. 이 검토는 코드 및 임시 DB에 근거한다. 운영 DB에서 권한을 직접 확인했다는 뜻은 아니다.

### 적용 전 추가 게이트

1. `performance` 카테고리 SQL을 먼저 검토·승인하고 적용한다.
2. 수정된 RPC 초안을 별도로 검토·승인한다. SQL 적용 직전 동일 이름 함수가 운영 DB에 없는지 확인한다. 현재 초안은 `CREATE FUNCTION`이므로 이미 존재하면 실패해야 한다.
3. 운영 DB에서 아래 읽기 전용 권한 조회를 수행한다. `anon/authenticated=false`, `service_role=true`, `prosecdef=false`, `search_path=` 빈 값이 예상 결과다. RLS와 기존 공개 조회 정책도 다시 대조한다.

```sql
select p.proname, p.prosecdef, p.proconfig,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as user_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as server_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'ingest_kopis_metropolitan_event';
```

SQL 적용 전에는 결과가 0행이어야 한다. 적용 후에는 1행이어야 한다. `search_path`는 `proconfig`에 `search_path=`로 나타난다. 권한 조회는 함수 실행이 아니며 데이터를 쓰지 않는다. 운영 환경의 실제 거부 응답 확인은 별도 승인된 검증 단계에서 수행한다.

## 3. 서버 전용 키 설정

**후속 확인(2026-11-10):** 사용자가 로컬 `.env`에 `SUPABASE_SERVICE_ROLE_KEY`를 추가했다. Secret key 형식이며, 이 키로 Supabase `events`의 읽기 전용 건수 요청이 HTTP 200으로 성공했다. 조회 결과는 0건이다. 키 값은 출력하지 않았다. `.env`는 [.gitignore](../.gitignore)에 포함되며 [.env.example](../.env.example)에 변수 이름만 있다.

1. Supabase 대시보드의 **Project Settings → API Keys**에서 서버용 **Secret key**를 확인하거나 새로 만든다. 기존 프로젝트에 Legacy `service_role`만 있다면 그 키도 코드상 사용 가능하지만, 신규 Secret key가 권장된다. 현재 코드의 환경변수 이름은 호환성을 위해 `SUPABASE_SERVICE_ROLE_KEY`이다. [Supabase API 키 문서](https://supabase.com/docs/guides/getting-started/api-keys). **이 설정은 완료됐다.**
2. 프로젝트 루트의 `.env`에 `SUPABASE_SERVICE_ROLE_KEY=발급받은_서버용_키`를 한 줄로 추가한다. **키를 채팅·스크린샷·보고서·터미널 출력에 붙여 넣지 않는다.** `public/`이나 `SUPABASE_ANON_KEY`에는 넣지 않는다. **이 설정은 완료됐다.**
3. 이번 단계에서는 `KOPIS_INGESTION_WRITE_ENABLED=false`, `KOPIS_POSTFLIGHT_CONFIRMED=false`를 유지하고 `--write`를 실행하지 않는다. 키 설정만으로 수집기가 자동 실행되지는 않는다.

현재 [공개 인증 설정 라우트](../server.js)는 `SUPABASE_ANON_KEY`만 브라우저에 보낸다. [수집 저장소](../lib/ingestion/supabase-store.js)는 서버 명령에서만 서비스 키를 읽는다. 키를 넣은 뒤에도 운영 DB 쓰기를 시작하기 전에는 이 경계를 재확인한다.

## 4. Phase 3-C2 소규모 시험 수집 계획

**제안 기간:** 2026-11-10 ~ 2026-11-16, 단일 7일 창. 실제 KOPIS에서 조건에 맞는 공연 3개가 확인되지 않으면 대상을 억지로 채우지 않고 기간과 규모를 다시 보고한다. 현재 실 ID는 선택하지 않았고 이번 단계에서 API를 조회하지 않았다.

1. 읽기 전용으로 실제 서울 1건, 경기 **수원시 영통구** 1건, 인천 1건의 `mt20id`를 확인한다. 각 공연의 `mt10id`, 시설 상세 주소, 공식 지역 코드 일치 여부와 기간을 기록한다. 주소가 불분명하거나 수도권 밖이면 검토 대기/제외한다.
2. 현재 [수집 명령](../scripts/ingest-kopis.js)과 [러너](../lib/ingestion/kopis-runner.js)는 기간 내 **전체 페이지**를 읽는다. 따라서 C2 전에 최대 3개 `mt20id`만 처리하는 명시적 허용 목록과 상한을 구현·테스트한다. 이 기능 없이는 쓰기 모드를 사용하지 않는다.
3. 3개 ID에 대해 제한된 dry-run을 먼저 실행한다. 신규·중복·검토 대기 예상치를 확인하고 사용자에게 실제 저장 대상 ID·기간·예상 행 수를 보고한다.
4. 별도 승인 후 최초 저장은 최대 3개의 `draft` 행사, 최대 3개 장소, 행사·장소 출처 각 최대 3개, 실행 이력 1건이다. `event_occurrences`와 공개 행사 추가는 0건이다. 같은 3개 ID를 한 번 더 실행하여 신규 0건·중복/변경 없음 처리를 확인하고 실행 이력 1건을 더 남긴다. 실행당 KOPIS 상세 요청은 공연 3회 + 시설 최대 3회로 **정상 시 최대 6회**, 두 실행 합계 최대 12회다. 재시도 최대 3회까지 포함하면 최악의 네트워크 시도는 36회다. 후보 탐색용 목록 요청은 이 수치와 별개로, 실행 전 상한을 정해야 한다.
5. 원본 변경, 관리자 편집값 보호, 게시/보관 상태 보호, 주소 검토 대기, 일부 API 실패와 롤백은 임시 DB·가짜 KOPIS 응답으로 먼저 시험한다. 실제 KOPIS 원본을 고치거나 운영 DB에 불필요한 시험 행을 넣지 않는다. 자연 발생한 변경이 없으면 운영 DB 변경 갱신은 **미검증**으로 남긴다.
6. 실패 시 중단 후 `ingestion_runs`·`ingestion_run_items`와 출처 ID로 저장 범위를 확인한다. 항목별 RPC 실패는 원자적으로 롤백되므로 해당 항목만 수정 후 재시도한다. 프로세스가 종료되어 `running` 이력이 남으면 별도 승인된 복구 절차로 상태를 정리한다. 대량 재실행이나 기존 행사 삭제는 하지 않는다.

위 수치는 **3개 후보가 실제 검증을 통과한다는 가정에 따른 상한**이다. 이번 작업에서 실제 수집·저장은 0건이다. C2에서 실 ID와 분류 코드가 확정되면 예상 요청 수와 행 수를 다시 계산하고, DB 기록 전 별도 승인을 받는다.

## 5. 검증 결과 및 한계

- `npm test`: **27/27 통과**. 테스트 서버 포트가 제한된 샌드박스에서는 2개가 `EPERM`으로 실패하여, 동일 명령을 허용된 환경에서 다시 실행해 모두 통과했다. 외부 API나 운영 DB를 호출하지 않는 테스트다.
- [임시 DB RPC 테스트](../test/kopis-rpc.test.js): PGlite에 서울·수도권·새 카테고리·RPC SQL을 순서대로 적용했다. `anon`/`authenticated` 실행권 없음, `service_role` 실행권 있음, 신규/재수집, 같은 시설 ID 재사용, 관리자의 제목 수정 보존, `published`/`archived` 자동 변경 차단, 잘못된 날짜의 전체 롤백, 위조 스냅샷·추가 키·누락 ID·키가 포함된 출처 URL 거부, 일반 공연의 형태 누락/NULL 거부를 확인했다. PGlite는 운영 Supabase의 동시 실행·PostgREST 권한을 대체하지 않는다.
- 운영 DB: 후속 단계에서 Secret key로 `events`의 읽기 전용 건수 조회 **1회 성공(0건)**. 쓰기·SQL 적용 **0회**. 다른 테이블과 운영 RPC 권한은 이 확인만으로 검증되지 않는다. 사후 점검 14/14는 사용자 보고 기준이다.
- 공개 KOPIS·문화정보 API, UI, Supabase 기존 테이블/RLS, Git 상태는 이 작업에서 변경하지 않았다.

## 6. 승인 및 다음 단계

현재 승인되지 않았고 **실행하지 않은 작업**은 다음과 같다.

1. [일반 공연 카테고리 SQL 초안](../supabase/migrations/20261110_performance_category_draft.sql)의 운영 DB 적용. 기존 카테고리 CHECK만 넓히고 새 일반 공연의 형태를 검증한다.
2. [강화된 KOPIS RPC SQL 초안](../supabase/migrations/20261110_kopis_ingestion_rpc.sql)의 운영 DB 적용. 신규 함수 및 `service_role` 전용 EXECUTE 권한이 생긴다.
3. 승인된 스키마에 맞춘 KOPIS 매핑 변경과 3개 ID 상한 기능 구현 및 재검증.
4. **별도 Phase 3-C2 승인** 아래에서만 실 ID·기간·예상 행 수를 다시 제시한 뒤 운영 DB에 최대 3건의 초안 공연을 시험 저장한다.

현재 수집기는 분류 근거 없이는 일반 공연을 저장하지 못하고, 전체 페이지 순회 상한도 3건이 아니다. 따라서 위 SQL 초안이 승인되더라도 **실제 저장은 아직 시작할 수 없다.**
