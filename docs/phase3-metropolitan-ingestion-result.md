# Phase 3 수도권 공연 수집 — 3-A 사전 점검과 설계

작성일: 2026-11-10. **3-A 최종 검토 결과**이며, 3-B 수집 구현·3-C 실제 수집·3-D UI 연결은 승인 전이라 진행하지 않았다. 이 문서와 SQL은 Supabase DB에 적용하지 않았다.

## 실제 DB 상태와 확인 한계

로컬 `.env`의 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `KOPIS_API_KEY`, `CULTURE_API_KEY`는 설정돼 있다. `SUPABASE_SERVICE_ROLE_KEY`는 설정돼 있지 않다. 값은 확인·출력하지 않았다. `.gitignore`는 `.env`를 제외한다.

사용자가 Supabase SQL Editor에서 확인한 정확한 행 수는 `events`, `venues`, `event_occurrences`, `event_sources`, `event_submissions`, `ingestion_runs` 모두 **0건**이다. `event_admins` 행 수는 전달되지 않았으며 이 마이그레이션은 그 테이블을 수정하지 않는다. 위 6개와 `event_admins` 모두 RLS 활성화, `rls_forced=false`라고 확인됐다. 이전 익명 Data API의 `events`·`event_occurrences`·`venues` 0건 조회와 `event_sources`·`event_submissions`·`ingestion_runs`의 읽기 거부 결과도 이 상태와 모순되지 않는다.

사용자가 보낸 SQL Editor 화면에서 `venues_address_check`, `venues_check1`, `venues_district_check`와 유지할 `venues_check`의 정의 앞부분을 확인했다. 화면 폭 때문에 긴 정의의 끝부분과 일부 RLS 정책식은 잘려 있다. 전체 정의는 [기존 서울 행사 SQL](../supabase/migrations/20261109_seoul_events.sql)에 명시돼 있으며, 실제 DB가 이 파일과 완전히 동일한지는 화면만으로 단정하지 않는다. 최종 SQL은 제약 이름과 주요 정의, 공개 읽기 정책, RLS 활성화, 6개 테이블 0건을 실행 전 검사하고 다르면 트랜잭션을 중단한다.

[읽기 전용 사전 점검 SQL](../supabase/preflight_metropolitan_events.sql)은 대상 7개 테이블의 실제 존재·정확한 행 수, 열, 제약, 인덱스, RLS 정책, 상태별 건수를 확인한다. Supabase SQL Editor에서 **마이그레이션 전에** 실행해 결과를 검토해야 한다. 이 SQL에는 쓰기 명령이 없다.

## 기존 구조와 확장 원칙

기준은 [기존 서울 행사 SQL](../supabase/migrations/20261109_seoul_events.sql)이다. `events.venue_id → venues.id`, `event_occurrences.event_id → events.id`, `event_sources.event_id → events.id`이며 `(provider, external_id)`가 유일하다. `events`는 내부 UUID와 `draft/published/archived`를 분리한다. `event_occurrences`는 확인된 회차 전용이고 행사 기간은 `events.start_date/end_date`에 저장한다. 기존 `venues`에는 서울 주소·25개 자치구만 허용하는 검사식이 있다. `ingestion_runs`에는 시작·종료와 생성·수정·중복 건수가 있지만 대상 기간·제외·실패 건수는 없다.

[수도권 확장 최종 검토 SQL](../supabase/migrations/20261110_metropolitan_events.sql)은 기존 행을 삭제하거나 자동 갱신하지 않는다. 서울 전용 장소 검사 3개를 제거하고 기존 `district` 값을 보존한 채, 공식 법정동 코드용 `sido_code/sigungu_code`와 이름, 상위 시와 하위 구의 코드·이름, 주소 출처, `region_status`를 추가한다. 서울·경기·인천의 시도 루트 코드만 허용하고 **경기도 시·군 목록은 제한하지 않는다**. `city_code/city_name`과 `district_code/district_name`을 분리해 `수원시 영통구`처럼 계층이 있는 주소를 표현한다. 예를 들어 수원 영통구는 `경기도` + `수원시` + `영통구`를 각각 저장하고, `sigungu_code`는 최하위 확인 단위의 코드가 된다. 코드는 [행정표준코드 법정동코드목록](https://www.code.go.kr/stdcode/regCodeL.do?menuNo=101010100010)의 유효한 10자리 코드에서 검증해야 하며, 수집기에서는 코드 목록의 기준일과 출처를 관리한다. 장소 이름이나 KOPIS `area`만으로 코드를 채우지 않는다. 행정 코드 변경 공지가 있으므로 코드 목록은 갱신 가능해야 한다.

제거할 세 검사식의 기준 SQL 정의는 다음과 같다. `venues_address_check`: `address ~ '^서울(특별시)?[[:space:]]'`; `venues_district_check`: `district`가 서울 25개 자치구 중 하나; `venues_check1`: 주소가 `서울 + district` 순서로 시작. 세 식은 경기·인천 주소의 INSERT를 막으므로 제거가 필요하다. `venues_check`는 위도와 경도의 NULL 여부가 같아야 한다는 식이며 **유지**한다. 위도·경도 범위 검사, 장소명 검사, 위치 상태 검사도 유지한다. `district`의 기존 NOT NULL을 해제해 경기의 시·군 및 중첩 구 구조를 허용한다.

기존 6개 테이블이 0건이므로 백필·데이터 변환·기존 공개 행사 영향은 없다. 새 행사 공개 시에는 지역과 위치가 모두 검증된 장소만 허용한다. 공개된 장소를 나중에 미검증으로 낮추는 업데이트도 차단한다. `event_admins`와 기존 사용자 데이터는 건드리지 않는다.

## 추가 관계와 수집 이력

| 대상 | 변경 | 목적 |
| --- | --- | --- |
| `venues` | 지역·주소 출처 필드 및 지역 인덱스 | 수도권 검증과 시·군·구 필터 |
| `venue_sources` 신규 | `venue_id → venues.id`, `(provider, external_id)` 유일 | KOPIS `mt10id`로 공연장을 안정적으로 식별 |
| `event_sources` | 원본 스냅샷, 마지막 반영 스냅샷, 검토 필요 표시 | 원본 변경과 관리자 편집을 구분 |
| `ingestion_runs` | 대상 기간, 변경 없음·제외·실패 건수, `partial` 상태 | 실패가 섞인 실행도 요약 |
| `ingestion_run_items` 신규 | `run_id → ingestion_runs.id`, 제외/검토/실패 사유 | 항목별 실패·불명확 주소 기록 |

새 테이블에는 RLS를 켜고 익명·일반 사용자 쓰기를 막는다. `service_role`만 수집 쓰기가 가능하며 인증된 관리자는 기존 `is_seoul_event_admin()` 판별을 통해 읽기만 가능하다. 기존 RLS 정책은 수정하지 않는다. 전달받은 화면의 정책 이름·명령·역할은 기존 SQL의 공개/관리자 정책과 일치한다. 잘린 정책식 전체를 실제 DB에서 확인한 것은 아니므로 최종 SQL은 핵심 공개 읽기 정책의 존재와 조건을 검사한다. 관리자는 클라이언트에서 자체 지정할 수 없다.

## KOPIS 매핑과 안전한 재수집 설계

[KOPIS 공식 개발 가이드](https://kopis.or.kr/upload/openApi/%EA%B3%B5%EC%97%B0%EC%98%88%EC%88%A0%ED%86%B5%ED%95%A9%EC%A0%84%EC%82%B0%EB%A7%9DOpenAPI%EA%B0%9C%EB%B0%9C%EA%B0%80%EC%9D%B4%EB%93%9C.pdf)의 공연 목록 `pblprfr`은 31일 이하 기간으로 페이지를 돌고, 상세 `pblprfr/{mt20id}`에서 공연장 ID `mt10id`와 갱신 정보를 받는다. 공연장 상세 `prfplc/{mt10id}`의 주소 `adres`와 확인 가능한 좌표를 우선 사용한다. `signgucode`는 요청 범위를 줄이는 데 사용할 수 있으나 최종 지역 판정은 검증된 **공연장 주소 + 공식 행정 코드**로 한다. `afterdate`가 지원되더라도 최초 수집에서는 기간별 전체 페이지를 확인하고, 이후 변경 조회와 주기적 전체 재검사를 병행한다. `dtguidance` 같은 자유 서술 일정이나 `prfpdfrom/prfpdto` 기간을 실제 회차로 간주하지 않는다.

기존 [KOPIS 코드](../lib/kopis.js)는 목록·상세 프록시만 구현하며 `mt10id`와 `updatedate`를 내부 응답에 보존하지 않고 시설 상세도 호출하지 않는다. [서울 매핑 코드](../lib/seoul-event-mapping.js)는 별도로 검증된 서울 주소를 요구하고 공연장을 실내/거리로 구분한 경우에만 초안을 만든다. 3-B에서는 기존 공개 API를 유지하며 별도 수집 경로에서 원본 상세·시설 상세를 사용한다. 실내 공연 여부가 확인되지 않으면 임의 분류하지 않고 검토 대기로 둔다. 문화정보 전시는 현재 카테고리 범위 밖이며 DB 수집은 다음 단계다. 기존 전시 API의 `area`만으로 경기·인천 세부 지역을 검증할 수 없으며 상세 주소 확인이 필요하다.

3-B 수집기는 `(provider='kopis', external_id=mt20id)`를 조회·잠금한 단일 트랜잭션으로 신규 `draft` 행사와 출처를 함께 기록해야 한다. KOPIS `mt10id`는 `venue_sources`에서 유일하게 관리한다. 재실행 때 원본 해시가 같으면 `unchanged_count`를 늘리고, 달라지면 `source_snapshot`을 갱신한다. 관리자 편집값 또는 `published` 행의 공개 필드는 자동으로 덮어쓰지 않고 `needs_review`로 남긴다. 자동 갱신 가능한 `draft` 필드도 `last_applied_snapshot`과 현재 값을 비교해 변경되지 않은 필드만 반영한다. 항목별 실패는 `ingestion_run_items`에 남기고 나머지 항목을 계속 처리한다. 재시도는 공급자 ID 유일 제약과 트랜잭션을 기준으로 멱등 처리한다. 원본 URL·로그·스냅샷에는 API 키가 들어간 요청 URL을 저장하지 않는다.

## UI 준비와 기존 기능

[현재 화면](../public/index.html)의 헤더 검색·행사 목록·달력은 [브라우저 앱](../public/js/app.js)의 기존 KOPIS/문화정보 API 데이터와 브라우저 개인 저장을 사용한다. 현재 `isSeoul` 필터는 `area/address`의 문자열에 `서울`이 포함되는지만 보므로 수도권 검증 필터로 재사용할 수 없다. 3-D에서는 출처가 구분된 DB 공개 조회 모델에 `sido_code/sigungu_code`를 함께 제공하고 `전체/서울/경기/인천 → 시·군·구`를 단계적으로 적용한다. 검색어와 지역 조건은 동시에 적용하며, 주소가 미검증인 기존 API 항목은 임의의 지역에 배치하지 않는다. 제목은 `수도권 공연·전시 찾기`, 배너 문구는 `좋아하는 문화생활을, 내 달력에 담다.`로 바꿀 계획이다. 공개 DB 조회가 검증되기 전에는 현재 공연·전시 API, 달력·찜·로그인을 유지한다. 이번 3-A에서는 UI를 변경하지 않았다.

## 검증 상태와 다음 단계

| 항목 | 상태 |
| --- | --- |
| 기존 테이블의 익명 API 접근 | 확인: 3개 조회 가능, 3개 보호됨 |
| 실제 행 수 | 사용자 SQL Editor 확인: 6개 주요 테이블 모두 0건; `event_admins` 행 수 미확인 |
| 기존 제약·RLS | RLS 7개 활성화, `rls_forced=false`; 세 서울 전용 제약과 좌표 짝 제약 이름 확인. 긴 정의와 일부 정책식은 화면에서 잘림 |
| 마이그레이션 실제 실행 | 미실행 |
| KOPIS 수도권 수집 및 건수 | 미구현, 실제 저장 0건 추가 |
| 재수집·변경·일부 실패 검증 | 미구현 |
| 지역별 UI 검증 | 미실행, UI 코드 변경 없음 |
| 기존 API·매핑 회귀 테스트 | `npm test` 15개 통과. 첫 샌드박스 실행에서 로컬 포트 권한 때문에 2개 실패했으나, 허용된 실행 환경에서 재실행해 모두 통과 |

실제 Supabase에는 SQL을 적용하지 않았다. 별도 **임시 PGlite PostgreSQL 호환 DB**에 기존 서울 스키마를 만든 후 수도권 SQL을 실행했다. 같은 DDL의 `COMMIT`을 `ROLLBACK`으로 바꾼 검증에서 신규 테이블·열이 남지 않는 것을 확인했고, 실제 실행에서는 서울·수원 영통구·인천의 검증 장소 3건 입력에 성공했다. 공개 행사에 미검증 장소를 연결하려는 시도와 공개 행사 장소를 미검증으로 낮추려는 시도는 거부됐다. 새 테이블 RLS가 켜졌고 익명 사용자의 출처 쓰기가 거부되며 공개 행사 1건만 조회되는 것도 확인했다. **임시 DB 결과는 Supabase 운영 DB의 확장 기능·역할 설정까지 동일함을 보증하지 않는다.**

예상 적용 영향: `venues`의 서울 전용 CHECK 3개 제거 및 지역 열·검사 추가, `district` NOT NULL 해제; `event_sources`와 `ingestion_runs`의 열·검사 추가; `venue_sources`와 `ingestion_run_items` 신규 생성; 새 인덱스 3개, 공개 장소 검증 함수·트리거 2개 생성. `ingestion_runs_status_check`는 `partial`을 허용하도록 교체한다. 모두 하나의 트랜잭션으로 실행되며 전제 조건이 다르면 적용 전에 중단한다. 기존 6개 테이블은 0건이므로 기존 행의 변경·삭제는 예상되지 않는다.

다음 순서는 **마이그레이션 적용 승인 → 실제 DB 적용과 구조·RLS 재확인 → 3-B 수집 코드 → 쓰기 전 수집 대상·예상 건수 보고와 승인 → 3-C 실제 수집/검증 → 3-D 공개 조회·지역 UI**다. 현재는 마이그레이션 승인 대기 상태다. 서버 전용 키는 승인 후 로컬 `.env`에 `SUPABASE_SERVICE_ROLE_KEY`로 설정해야 하며 값은 공유하지 않는다. 자동 스케줄러는 운영 환경 결정 전까지 실행하지 않는다.
