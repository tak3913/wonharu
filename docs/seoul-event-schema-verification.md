# 서울 행사 DB 적용 확인

확인일: 2026-11-10. 사용자가 `supabase/migrations/20261109_seoul_events.sql`을 Supabase SQL Editor에서 실행했고 `Success. No rows returned`를 확인했다. SQL DDL에는 결과 행이 없으므로 이 메시지는 정상이다.

프로젝트의 현재 `SUPABASE_URL`과 anon 키로 읽기 전용 Data API 요청을 다시 실행했다. 비밀 키와 사용자 데이터는 출력하지 않았다.

| 대상 | 익명 요청 결과 | 확인 가능한 사실 |
| --- | --- | --- |
| `events`, `venues`, `event_occurrences` | HTTP 200, `Content-Range: */0` | 공개 조회가 가능하며 익명 사용자에게 보이는 행은 0건. 핵심 컬럼 조회도 성공. |
| `event_sources`, `event_submissions`, `ingestion_runs`, `event_admins` | HTTP 401, PostgreSQL `42501` | 익명 사용자의 직접 조회는 차단됨. |
| 기존 `shows`, `schedules`, `reviews` | HTTP 404, `PGRST205` | 기존 테이블은 Data API에서 여전히 찾을 수 없음. |

따라서 새 테이블이 API에 반영됐고, 익명 조회 권한은 의도한 기본 구분과 일치한다. `*/0`은 **익명에게 보이는 공개 행 0건**이지, RLS로 숨겨진 비공개 행까지 포함한 실제 전체 행 수는 아니다. 이번 마이그레이션은 새 테이블만 만들므로 현재 데이터 수집 건수는 0건으로 예상되지만, 관리자 권한으로 센 정확한 전체 행 수는 아직 확인하지 않았다.

현재 `.env`에는 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, KOPIS 키, 문화정보 키가 있으나 수집 서버용 Supabase 비밀 키는 없다. 데이터 수집 명령과 쓰기 검증은 아직 구현·실행하지 않았다. 일반 로그인 사용자와 관리자 계정의 RLS 허용/차단도 실제 계정으로 검증하지 못했다. 기존 달력·공연·전시 조회 경로는 변경하지 않았다.

다음 단계는 서버 전용 Supabase 비밀 키 준비, 검증된 서울 장소 데이터 확보, 수집 명령 구현, 멱등성 및 RLS 계정별 검증이다. 비밀 키는 채팅에 보내지 않고 서버의 `.env`에만 보관한다.
