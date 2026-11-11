# Phase 3-C2 준비: SQL 최종 검토와 소규모 시험 수집 제한

작성일: 2026-11-10. **운영 Supabase에 SQL을 적용하거나 INSERT/UPDATE/DELETE를 실행하지 않았다. KOPIS 실데이터 조회·수집도 실행하지 않았다.** 이 보고서는 코드·임시 PGlite DB·가짜 API 응답을 기준으로 한다.

## 1. SQL 최종 검토

| 점검 항목 | 결과 |
| --- | --- |
| 기존 CHECK·RLS | [카테고리 SQL](../supabase/migrations/20261110_performance_category_draft.sql)은 기존 네 카테고리를 유지하고 `performance`만 추가한다. `performance`에는 `details.performance_form`의 `indoor/outdoor/street/unknown`을 요구한다. RLS와 기존 정책·GRANT를 수정하지 않는다. 두 SQL 모두 필요한 테이블의 RLS가 꺼져 있으면 적용을 중단하도록 보강했다. 임시 DB에서 `events` RLS 및 `events_read` 정책 유지 확인. |
| 기존 데이터 | 두 SQL에 기존 행 DELETE/UPDATE/TRUNCATE가 없다. 카테고리 CHECK 교체와 검증 중 테이블 잠금이 발생할 수 있지만 행을 다시 쓰거나 삭제하지 않는다. 기존 `indoor_performance` 행에 새 형태 필드를 요구하지 않는다. |
| RPC 권한 | [RPC SQL](../supabase/migrations/20261110_kopis_ingestion_rpc.sql)은 `PUBLIC`, `anon`, `authenticated`의 EXECUTE를 회수하고 `service_role`에만 부여한다. 생성·REVOKE·GRANT는 한 트랜잭션이다. 임시 DB에서 권한 `false/false/true` 확인. |
| 함수 보안 | `SECURITY INVOKER`, 빈 `search_path`, `current_user = service_role` 조건. 임시 DB에서 `prosecdef=false`, `proconfig={search_path=""}` 확인. 함수 소유자의 권한으로 실행하지 않는다. |
| JSON·출처 검증 | 객체 유형, 허용 속성, KOPIS 공연·시설 ID 형식, 서울·경기·인천 코드, 장소 검증 상태, 정확한 공식 출처 URL, `source_snapshot`과 행사·장소 입력의 일치 여부를 확인한다. 날짜 형식과 DB 제약도 적용한다. |
| 원자성·중복 | 공연·장소·출처 한 항목은 단일 RPC 트랜잭션에 저장한다. 같은 `mt20id`·`mt10id`는 유일 제약과 트랜잭션 자문 잠금으로 보호한다. 잘못된 날짜로 실패할 때 새 장소 출처까지 롤백됨을 임시 DB에서 확인했다. 실행 이력과 항목 로그는 별도 호출이다. |
| 관리자 편집·게시 | draft의 필드는 마지막 자동 적용값과 같은 경우에만 변경한다. 관리자가 수정한 값은 보존하고 `needs_review`를 표시한다. published/archived 행사의 공개 필드는 자동 변경하지 않는다. 새 행사는 draft, 새 장소의 위치는 unverified이다. |
| 함수 이름 충돌 | 운영 DB의 동일 이름 **모든 오버로드**가 있으면 RPC SQL이 예외를 내고 중단하도록 보강했다. 현재 서비스 키의 REST 조회만으로 운영 DB `pg_proc`를 직접 확인할 수는 없으므로 적용 직전 SQL Editor에서 조회해야 한다. |

**남는 검증:** PGlite는 단일 연결 테스트이므로 실제 병렬 트랜잭션의 잠금 경쟁을 증명하지 않는다. 운영 DB의 함수 존재·권한·정책도 현재 직접 조회하지 못했다. 서비스 키는 RLS를 우회할 수 있으므로 공개 라우트나 브라우저에 전달하지 않는다. RPC는 동적 SQL을 사용하지 않지만, 허용된 설명 텍스트 안의 비밀값까지 DB에서 판별할 수는 없다.

### 적용 순서와 실제 DB 영향

1. **별도 승인 후**, 운영 DB에서 `events`/`venues`/`event_sources`/`ingestion_runs` 및 신규 관련 테이블의 존재·행 수, 기존 CHECK, RLS와 공개 조회 정책, 같은 이름의 RPC 부재를 다시 확인한다. 사전 조건이 다르면 중단한다.
2. [20261110_performance_category_draft.sql](../supabase/migrations/20261110_performance_category_draft.sql)을 단일 트랜잭션으로 적용한다. 영향: `events_category_check` 교체, `events_performance_form_check` 추가. 테이블·열·행·RLS 변경 없음.
3. [20261110_kopis_ingestion_rpc.sql](../supabase/migrations/20261110_kopis_ingestion_rpc.sql)을 단일 트랜잭션으로 적용한다. 영향: `public.ingest_kopis_metropolitan_event` 함수 1개와 `service_role` EXECUTE 권한 생성. 함수 설치만으로 공연 행이 생기지는 않는다.
4. 적용 후 CHECK·함수 `prosecdef`/`proconfig`·`has_function_privilege`·RLS·기존 API를 읽기 전용으로 확인한다. 실제 병렬 호출과 저장은 별도 승인된 시험 단계에서만 수행한다.

운영 `events` 0건은 앞선 서버 키의 읽기 전용 건수 조회 결과다. 다른 테이블 행 수와 SQL 카탈로그는 이 단계에서 운영 DB에 직접 확인하지 않았으므로 적용 직전 재확인해야 한다.

## 2. 일반 공연 매핑

[KOPIS 매핑](../lib/ingestion/kopis-mapping.js)은 지역·주소·공연 기간 검증을 통과한 신규 공연을 `category=performance`로 만든다. 공연 형태는 신뢰할 수 있는 분류 근거가 없으면 `details.performance_form=unknown`이다. 근거 URL을 가진 기존 공연장 분류 파일의 `indoor_performance`/`street_performance` 값은 각각 `indoor`/`street` 형태로 읽어 호환성을 유지한다. `form=outdoor`도 근거 URL이 있을 때만 인정한다. KOPIS `genrenm`은 `details.genre`에 매핑하며 임의의 장르 표준화는 하지 않는다.

기존 DB 카테고리 네 개를 제거하거나 기존 행을 재분류하지 않았다. `event_occurrences`는 생성하지 않고 시작·종료일은 공연 기간으로만 저장한다. 기존 KOPIS·문화정보 공개 API, 화면, 개인 달력·찜·로그인 코드는 변경하지 않았다. **운영 DB에 카테고리 SQL이 적용되기 전에는 새 매핑 결과를 저장할 수 없다.**

## 3. 시험 수집 제한 구현

수정 파일: [러너](../lib/ingestion/kopis-runner.js), [CLI](../scripts/ingest-kopis.js), [.env.example](../.env.example), [매핑](../lib/ingestion/kopis-mapping.js), 두 SQL 초안과 [수집 테스트](../test/kopis-ingestion.test.js), [RPC 테스트](../test/kopis-rpc.test.js).

시험 모드는 `--trial --ids <실제 PF ID 목록> --limit <1~3> --max-pages <1~3>`을 모두 요구한다. 쉼표로 구분한 ID는 중복 없이 최대 3개이며, 처리 상한 이하이어야 한다. 기간은 최대 7일, 목록은 **페이지당 20행·전체 최대 3페이지**로 제한된다. 러너 내부에서도 이 조건을 다시 검사하므로 호출자가 기존 일반 모드의 `rows=100`, `maxPages=200`을 넘겨도 시험 모드의 상한은 늘지 않는다.

허용 ID를 제한된 목록 페이지에서 모두 찾기 전에는 실행 이력도 만들지 않는다. 일부 ID가 없거나 목록 요청에 실패하면 시험 실행은 저장 없이 종료하고 사유를 반환한다. 찾은 뒤에는 허용 ID만 상세 조회·처리한다. 상세 응답의 `mt20id`가 요청 ID와 다르면 저장하지 않는다. Dry-run과 저장 모드에 같은 상한이 적용된다.

기존 전체 기간 조회 모드는 유지했다. 다만 `--write`를 시험 모드 없이 사용할 때는 기존 쓰기 플래그 외에 `KOPIS_FULL_INGESTION_WRITE_ENABLED=true`가 추가로 필요하다. [.env.example](../.env.example)의 기본값은 `false`이며, 현재 운영 쓰기 플래그도 꺼져 있다. 이번 단계에서는 어떤 쓰기 플래그도 켜지 않았다.

형식 예시(실제 ID를 선정한 뒤에만 사용):

```sh
npm run ingest:kopis -- --start 2026-11-10 --end 2026-11-16 \
  --trial --ids PF_ID_1,PF_ID_2,PF_ID_3 --limit 3 --max-pages 3
```

위 `PF_ID_*`는 자리표시자로, 실제 숫자 ID가 아니어서 그대로 실행하면 검증에서 거부된다. 명령의 기본값은 dry-run이다. **이 작업에서는 위 명령을 실행하지 않았다.**

## 4. 검증 결과

- `npm test`: **31/31 통과**. 기존 27개 테스트를 유지하고 시험 제한 관련 4개 테스트를 추가했다. KOPIS·Supabase 실서비스 호출은 없다.
- 매핑 테스트: `performance`, `unknown`, KOPIS 장르 원문, 기존 분류 파일의 `indoor` 변환, 근거 없는 분류의 `unknown`, 회차 0건.
- 제한 테스트: ID 4개·처리 상한 초과·페이지 상한 초과 거부; 허용 목록 밖 상세 조회 없음; 20행·2페이지 적용; 허용 ID 미발견 시 DB 쓰기 0회; 목록 ID와 상세 ID 불일치 시 저장 0회; 동일 ID 재수집 시 신규 중복 생성 없음.
- 임시 PGlite DB: 서울·수도권·일반 공연·RPC SQL을 순서대로 적용. 기존 카테고리 삽입 가능, `events` RLS·공개 조회 정책 유지, 권한 `anon=false/authenticated=false/service_role=true`, `SECURITY INVOKER`, 빈 `search_path`, 신규/재수집/수정/게시 보호/롤백 확인.
- 운영 DB SQL 적용 0회, 공연 INSERT/UPDATE/DELETE 0회, KOPIS 실데이터 수집 0회.

## 5. 실제 수집 전 승인·확인 항목

1. 두 SQL 초안의 **운영 DB 적용 승인**. 적용 전 사전 조건 재확인과 적용 후 권한 점검이 필요하다.
2. 실제 서울·수원·인천 공연 ID 최대 3개를 제한된 읽기 전용 탐색으로 선정하고, 주소·기간·예상 요청 수·예상 저장 행 수를 다시 보고한다. 허용 ID가 첫 3페이지·20행 제한 안에 없으면 조건을 재검토한다. 임의로 상한을 높이지 않는다.
3. 그 결과를 검토한 뒤 **실제 DB 시험 저장에 대한 별도 승인**을 받는다. 승인 전에는 `--write`나 쓰기 플래그를 사용하지 않는다.

승인 전까지 이 단계의 SQL은 검토용 파일이며 운영 DB에 적용하지 않는다.
