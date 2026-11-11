# Phase 3-C2 — SQL 적용 사전 점검과 KOPIS 후보 탐색

작성일: 2026-11-10. **운영 Supabase에 SQL을 적용하거나 INSERT/UPDATE/DELETE를 실행하지 않았다. `--write`와 쓰기 플래그를 사용하지 않았다.** KOPIS 조회는 2026-11-10~16, 목록 3페이지·페이지당 20건으로 제한했다.

## 1. 운영 DB 사전 점검

[SQL Editor용 읽기 전용 점검 SQL](../supabase/preflight_phase3_c2.sql)을 작성했다. 실행 결과는 7개 결과표이며, 순서대로 ① 9개 테이블 존재·정확한 행 수 ② 관련 CHECK/UNIQUE 정의 ③ RLS ④ 공개 조회 정책 ⑤ 동일 이름 함수 ⑥ 누락 컬럼 ⑦ 요약 게이트 9개를 보여준다. **실제 운영 SQL Editor에서는 아직 실행되지 않았다.**

서버용 Secret key의 REST **HEAD/COUNT 읽기**로 확인한 9개 테이블은 `events`, `event_occurrences`, `venues`, `event_sources`, `event_submissions`, `ingestion_runs`, `event_admins`, `venue_sources`, `ingestion_run_items`이며, 2026-11-10 조회 시 모두 **존재하고 0건**이었다. 첫 `event_admins` 조회는 `id`가 아닌 `user_id`를 사용해야 하는데 잘못된 열 이름으로 HTTP 400을 받았다. `user_id`로 재조회해 HTTP 200·0건을 확인했다. 다른 테이블이나 데이터를 변경하지 않았다.

임시 PGlite DB에 기존 서울·수도권 SQL을 적용한 다음 점검 SQL을 실행한 결과, 7개 결과표가 생성됐고 누락 컬럼은 0개, 요약 게이트 9개는 모두 `true`였다. 이것은 **점검 SQL의 문법·예상 구조 검증**이며 운영 DB 카탈로그의 확인 결과가 아니다.

운영 DB 적용 전에는 사용자가 **대상 Supabase 프로젝트의 SQL Editor에서** [점검 SQL](../supabase/preflight_phase3_c2.sql)을 실행해야 한다. 예상 결과: 9개 테이블 존재, 핵심 6개 테이블 행 수 0건, 누락 컬럼 0행, `ingest_kopis_metropolitan_event` 조회 0행, 요약 게이트 9개 모두 `true`, 기존 `events_read`가 `published`만 공개. CHECK·UNIQUE 정의와 RLS 결과도 보고서의 SQL 초안과 일치해야 한다. **하나라도 다르면 두 마이그레이션 적용을 중단하고 원인을 먼저 확인한다.** 현재는 SQL Editor 결과가 없으므로 이 최종 게이트는 미완료다.

## 2. 적용 SQL 해시·순서·영향

두 적용 파일은 이번 작업에서 **수정하지 않았다**. SHA-256은 파일 원문 기준 다음과 같다.

| 적용 순서 | 파일 | SHA-256 |
| --- | --- | --- |
| 1 | [20261110_performance_category_draft.sql](../supabase/migrations/20261110_performance_category_draft.sql) | `7f4ed1026e43e8179ac26b435be3a7ea233f4a62c82f61f21d50115e890d9229` |
| 2 | [20261110_kopis_ingestion_rpc.sql](../supabase/migrations/20261110_kopis_ingestion_rpc.sql) | `952eff8dee4ce7b06dc640d8873bae6f6f8948de9beb38b93d921728c7b93681` |

1번은 `events_category_check`에 `performance`를 추가하고 `events_performance_form_check`를 추가한다. 기존 네 카테고리·행·RLS·정책은 유지한다. CHECK 교체·검증 중 `events` 테이블 잠금이 발생할 수 있다. 2번은 `public.ingest_kopis_metropolitan_event` 함수 1개를 만들고 `service_role`에만 EXECUTE를 부여한다. 함수 생성만으로 공연 데이터나 수집 이력이 생기지 않는다. 두 파일 모두 각각 단일 트랜잭션이다. 2번을 먼저 실행하면 선행 제약조건 검사가 실패하도록 되어 있다.

**롤백 초안:** [rollback_phase3_c2_draft.sql](../supabase/rollback_phase3_c2_draft.sql). 수집을 중지하고 함수 의존성을 확인한 뒤, 일반 `performance` 행이 **0건일 때만** RPC 삭제 → 새 형태 CHECK 제거 → 원래 네 카테고리 CHECK 복원을 한 트랜잭션으로 수행한다. 이미 `performance` 행이 있으면 SQL이 중단하며, 데이터를 삭제하거나 임의 재분류하지 않는다. 임시 DB에서 두 적용 SQL 뒤 롤백 초안 실행과 함수·형태 CHECK 제거를 확인했다. **운영 DB 롤백은 실행하지 않았다.**

## 3. 실제 KOPIS 후보 탐색

KOPIS 공식 [공연목록 개발가이드](https://kopis.or.kr/upload/openApi/%EA%B3%B5%EC%97%B0%EC%98%88%EC%88%A0%ED%86%B5%ED%95%A9%EC%A0%84%EC%82%B0%EB%A7%9DOpenAPI%EA%B0%9C%EB%B0%9C%EA%B0%80%EC%9D%B4%EB%93%9C.pdf)는 목록 기간·페이지 수와 `mt20id`를 정의한다. 이번 탐색은 기존 KOPIS 소스로 **필터 없는 목록 3페이지 × 20건 = 최대 60개 목록 행**만 읽었다. 목록 `area`는 상세 조회 우선순위에만 사용했고 지역 확정 근거로 사용하지 않았다. 공연 상세의 `mt10id`로 시설 상세를 조회한 뒤 그 주소를 공식 코드 어댑터와 대조했다.

| 지역 | 결과 | 상세 확인 |
| --- | --- | --- |
| 서울 | **1건 선정:** `PF305934`, **제26회 월드 2인극 페스티벌, 누구나 똑같은 강을 두 번 건널 수 없다.** | 시설 `FC004482`, `서울특별시 종로구 성균관로 15-10 (명륜3가)`, 2026-11-14~2026-11-14. 주소와 공식 서울 코드 `1100000000`, 종로구 코드 `1111000000` 일치. 공연 형태 `unknown`. |
| 경기 수원 | **선정 0건.** | 3건의 시설 주소는 각각 안산시·성남시·포천시로 확인돼 수원 후보가 아니었다. 다른 1건 `PF305522`의 공연 상세는 HTTP 400으로 주소를 검증할 수 없었다. |
| 인천 | **선정 0건.** | 목록에서 인천으로 표시된 `PF305675`, `PF305639`의 공연 상세가 각각 HTTP 400이었다. 시설 ID·주소·공식 코드가 확인되지 않아 선정하지 않았다. |

조회한 경기 비수원 ID는 `PF305872`, `PF305604`, `PF305532`이다. 목록 `area` 또는 공연장 이름만으로 수원·인천 행사를 만들지 않았다. 상세 HTTP 400의 원인은 이 조회만으로 확정할 수 없다. 3페이지 상한을 이미 사용했으므로 추가 목록 페이지를 조회하지 않았다. KOPIS [공통 지역 코드](https://www.kopis.or.kr/upload/openApi/%EA%B3%B5%EC%97%B0%EC%98%88%EC%88%A0%ED%86%B5%ED%95%A9%EC%A0%84%EC%82%B0%EB%A7%9DOpenAPI%EA%B3%B5%ED%86%B5%EC%BD%94%EB%93%9C.pdf)와 프로젝트 공식 코드 데이터의 지역 체계를 참고했다.

## 4. 제한된 dry-run

실제 검증된 `PF305934` **1개 ID만** `--trial --limit 1 --max-pages 1`로 dry-run했다. 날짜는 2026-11-10~16이다. 목록 1페이지 20건 안에서 ID를 찾은 후 공연·시설 상세를 다시 확인했다. `--write`는 사용하지 않았고 DB 쓰기는 0회다.

| 지표 | 결과 |
| --- | ---: |
| 처리 공연 / 서울 / 경기 / 인천 | 1 / 1 / 0 / 0 |
| 기존 KOPIS 출처 중복 예상 | 0 |
| 신규 저장 예상 / 변경 예상 / 검토 대기 예상 | 1 / 0 / 0 |
| 수도권 밖 제외 / 주소 미확인 / API 오류 | 0 / 0 / 0 |
| 실제 생성·갱신 | 0 / 0 |

실제 시험 저장이 **별도 승인**되면, 현재 9개 테이블이 0건인 상태를 기준으로 이 ID는 `events` 1행(draft), `venues` 1행(location unverified), `event_sources` 1행, `venue_sources` 1행, `ingestion_runs` 1행을 만들 것으로 예상한다. `event_occurrences`, `ingestion_run_items`, 공개 공연은 0행 예상이다. 이 예상은 운영 DB 상태가 계속 0건이고 각 RPC 호출이 성공한다는 조건부 수치다. 같은 ID 재수집은 새 공연·시설 행 없이 실행 이력만 추가될 것으로 예상한다.

## 5. API 요청 수와 오류

- 후보 탐색: 목록 **3페이지/3요청**, 공연 상세 **7요청**, 시설 상세 **4요청**, 합계 **14요청**. 상세 7건 중 **3건이 HTTP 400** (`PF305522`, `PF305675`, `PF305639`). 시설 상세는 성공한 공연 상세 4건에만 요청했다.
- dry-run: 목록 **1페이지/1요청**, 공연 상세 **1요청**, 시설 상세 **1요청**, 합계 **3요청**. API 오류 0건.
- 총 KOPIS HTTP 요청: **17건**, 목록 페이지는 탐색 3페이지와 동일 1페이지 재확인으로 총 4회 읽었다. 시험 수집 대상 선택에 사용한 서로 다른 목록 페이지는 **3페이지**다. 최초 샌드박스 네트워크 차단 시도는 KOPIS 응답을 받지 못했으며 위 HTTP 요청 수에 포함하지 않았다.

## 6. 승인 전 남은 작업

1. 운영 SQL Editor에서 [읽기 전용 사전 점검](../supabase/preflight_phase3_c2.sql)을 실행하고 **모든 결과표**를 확인한다. 현재 직접 확인한 것은 REST 행 수뿐이다. 함수 부재·CHECK·RLS·정책·컬럼은 운영 카탈로그 결과가 필요하다.
2. 사전 조건이 일치하면 위 SHA-256의 **두 SQL 파일 적용에 대한 명시적 승인**이 필요하다. 적용 후 권한·RLS·기존 API를 다시 점검한다.
3. 실제 공연 저장은 **또 다른 승인**이 필요하다. 현재 검증된 후보는 서울 1건뿐이므로 첫 저장 범위도 이 ID 1건으로 제한하는 것이 안전하다. 수원·인천은 3페이지 상한 안에서 검증된 후보가 없었으므로 이 단계에서 임의로 추가하지 않는다.

이 단계에서 운영 DB SQL 적용·공연 데이터 저장·자동 수집 실행은 모두 0회다.
