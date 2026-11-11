# 덕질달력 Phase 3-A 수도권 DB 마이그레이션 적용 결과

작성일: 2026-11-10 (Asia/Seoul)

## 적용 결과

**적용 성공.** 사용자가 승인한 [`20261110_metropolitan_events.sql`](../supabase/migrations/20261110_metropolitan_events.sql)을 Supabase SQL Editor에서 실행했고, `Success. No rows returned`가 표시됐다. 파일은 브라우저에서 로컬 원문을 열어 전체 복사한 뒤 SQL Editor에 붙여 넣었다. 실행 전후 파일 SHA-256은 `c186d7a39c02e6f079642eaa51b3036c51e51f8eed018f0b8232bb04e0f95aa9`로 같았다. SQL은 `BEGIN`과 `COMMIT`을 포함하며 전제 조건 불일치 시 트랜잭션이 중단되도록 작성돼 있다.

![Supabase SQL Editor의 적용 성공 화면](screenshots/phase3-metropolitan-migration-success.png)

대상은 로컬 `.env`의 Supabase 프로젝트 참조와 일치하는 `duck-calender`의 `main` 데이터베이스였다. DB 비밀번호·API 키·토큰 값은 화면, 보고서, 로그에 출력하지 않았다.

## 적용 전 최종 확인

| 항목 | 실제 확인 결과 |
| --- | --- |
| 기존 6개 주요 테이블 | `events`, `venues`, `event_occurrences`, `event_sources`, `event_submissions`, `ingestion_runs` 각 0건 |
| 서울 전용 CHECK | `venues_address_check`, `venues_district_check`, `venues_check1` 3개 존재 |
| 기존 RLS | 기존 7개 행사 테이블 모두 활성화 |
| 공개 읽기 정책 | `events_read`의 `published` 조건 및 `venues_read` 존재 확인 |
| 신규 테이블 | 적용 전 `venue_sources`, `ingestion_run_items` 모두 없음 |

SQL 파일 내부도 기존 서울 CHECK의 주요 정의, 관리자 판별 함수, RLS 상태, 공개 정책, 0건 상태를 다시 검사한다. 실제 실행이 성공했으므로 이 전제 검사를 통과했다.

## 적용된 구조

- `venues`: 시·도/시·군·구 코드와 명칭, 상위 시와 하위 구 코드·명칭, 주소 출처, 지역 검증 상태를 저장하는 열 10개 추가. 서울 전용 CHECK 3개 제거와 `district`의 NOT NULL 해제. 위도·경도 쌍, 좌표 범위, 장소명, 위치 상태 검사는 유지.
- `venue_sources` 신규: 공연장과 KOPIS 시설 ID 등 외부 시설 ID의 고유 연결.
- `event_sources`: 원본·마지막 반영 스냅샷 및 관리자 검토 필요 표시 열 추가.
- `ingestion_runs`: 대상 기간, 변경 없음·제외·실패 건수 추가. `partial` 상태 허용.
- `ingestion_run_items` 신규: 제외·검토·실패 항목의 이유 기록.
- 지역 조회 인덱스와 새 테이블 인덱스, 공개 행사에 검증된 수도권 장소를 요구하는 함수·트리거, 공개 장소의 검증 상태 하향을 막는 함수·트리거 추가.

기존 6개 테이블과 행은 삭제하지 않았다. KOPIS 데이터를 수집하거나 테스트 행을 운영 DB에 삽입하지 않았다.

## 적용 후 확인한 사항

읽기 전용 Supabase Data API에서 `venues`의 `sido_code`, `sigungu_code`, `city_code`, `district_code`, `region_status` 선택 요청이 HTTP 200으로 응답했다. `venue_sources`와 `ingestion_run_items`에 대한 익명 읽기는 HTTP 401/SQLSTATE `42501`로 차단됐다. 기존 `event_sources`와 `ingestion_runs`의 익명 읽기도 동일하게 차단됐다. 이는 새 열·테이블과 비공개 접근 설정이 적용됐다는 근거다.

실제 DB의 `pg_constraint`, `pg_trigger`, `pg_policies`, `pg_class`를 한 번에 재조회하는 [읽기 전용 사후 점검 SQL](../supabase/postflight_metropolitan_events.sql)을 작성했다. Chrome 사용 중 화면 전환으로 SQL Editor 후속 조회가 끊겨 **운영 DB에서 이 14개 점검 항목 전체를 실행 완료하지는 못했다**. 따라서 새 테이블의 RLS·트리거·GRANT가 실제 카탈로그에 기대대로 남았는지까지는 아직 직접 재확인하지 못했다. 익명 쓰기 차단과 미검증 행사 공개 차단을 운영 DB에서 테스트 INSERT로 확인하지 않았고, 운영 데이터 보호를 위해 테스트 행을 남기지 않았다.

별도 임시 PostgreSQL 호환 DB에서는 동일 SQL의 실행·롤백, 사후 점검 14개, 서울·수원 영통구·인천 장소 입력, 미검증 장소 공개 거부, 공개 장소 검증 상태 하향 거부, 익명 출처 쓰기 거부, 공개 행사 읽기를 확인했다. 이 검증은 실제 Supabase 권한 환경의 직접 확인을 대신하지 않는다.

## 기존 기능 검증

로컬 `http://localhost:4000/`은 HTTP 200으로 브랜드 HTML을 반환했다. 기존 `/api/shows?month=2026-11`과 `/api/exhibitions?month=2026-11`은 각각 HTTP 200과 30개 항목을 반환했고, `/api/auth/config`도 HTTP 200이었다. 별도 브라우저 탭에서 공연·전시 카드가 표시되고 KOPIS 공연 상세가 로드되는 것, 11월 13일 달력 선택 시 날짜별 공연 후보가 표시되는 것, 빈 찜 목록과 로그인 창이 열리는 것을 확인했다. 찜 저장·실제 로그인·개인 일정 저장은 테스트 데이터를 만들지 않기 위해 수행하지 않았다. `npm test`는 15개 모두 통과했다. 이번 마이그레이션에서 API·UI 소스는 변경하지 않았다.

## 발견된 문제와 다음 단계

마이그레이션 오류는 관찰되지 않았다. 남은 확인 사항은 운영 DB에서 [사후 점검 SQL](../supabase/postflight_metropolitan_events.sql)의 14개 결과가 모두 `true`인지 확인하는 것이다. 이 SQL은 읽기 전용이며 비밀값이나 행사 내용을 조회하지 않는다.

**Phase 3-B 수집 코드 구현은 착수할 수 있다.** 실제 DB에 공연을 기록하는 수집 실행은 사후 점검, 서버 전용 Supabase 키 설정, 수집 대상·예상 영향 보고 및 별도 승인 뒤에 진행해야 한다. 이번 작업에서는 3-B 구현·실제 수집·스케줄러 실행·Git 작업을 하지 않았다.
