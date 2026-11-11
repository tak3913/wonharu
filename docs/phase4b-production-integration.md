# 덕질달력 Phase 4-B 운영 연결 결과

확인일: 2026-11-11 (Asia/Seoul)

## 1. 운영 DB 변경 결과

**운영 DB 변경 없음.** [감사 마이그레이션](../supabase/migrations/20261111_event_admin_audit_draft.sql)은 아직 적용하지 않았다. 운영 PostgREST 조회에서 `event_admin_actions`는 404(`PGRST205`)로 부재했다. SQL Editor에서 읽기 전용 사전 점검의 앞 8개 항목(`events`·`venues`·`event_sources`·`event_admins` 존재, 감사 테이블·신규 CHECK·감사 함수 부재, `events` RLS)은 모두 `true`였다. 나머지 RLS·정책·데이터 안전 항목의 **운영 SQL Editor 결과는 끝까지 확인하지 못했다.** 따라서 승인 범위의 SQL이더라도 사전 조건을 전부 확인하기 전에는 적용하지 않았다.

서비스 역할의 읽기 전용 조회: `events` 1건, `venues` 1건, `event_sources` 1건, `event_admins` 0건. 대상 `PF305934`는 `draft`, 장소의 `region_status=verified`, `location_status=unverified`다. 익명 사용자는 공연 0건만 조회하며 `event_sources`와 `ingestion_runs` 직접 조회는 HTTP 401로 차단됐다.

운영 점검용 [사전 SQL](../supabase/preflight_phase4b.sql)과 [사후 SQL](../supabase/postflight_phase4b.sql)을 추가했다. 두 파일 모두 읽기 전용이다. 임시 PGlite DB에서는 사전 결과와 감사 SQL 적용 후 사후 결과의 모든 불리언 게이트가 통과했다.

## 2. 관리자 계정 권한 상태

지정 이메일: `tak3913@gmail.com`. Supabase Auth 관리자 API에서 사용자 목록은 **0명**이었고 지정 이메일 일치도 **0명**이다. 중복 계정 역시 없으며 확인 가능한 Auth UUID나 이메일 인증 상태가 없다. Supabase 대시보드의 소유자 로그인과 앱의 Supabase Auth 계정은 별개다. 임의 계정을 생성하지 않았고 `event_admins`에 권한을 부여하지 않았다. 기존 `is_seoul_event_admin()` 함수는 존재하며, 인증 정보가 없는 호출에서는 `false`였다.

## 3. 실제 관리자 화면 검증

Phase 4에서 만든 관리자 화면과 Auth 연결 코드는 유지했다. 실제 관리자 로그인, 공연 목록·상세·수정, 승인·취소, 감사 기록의 **운영 세션 검증은 미실행**이다. 지정 Auth 사용자가 없고 감사 SQL도 적용되지 않아 운영 계정으로 검증할 수 없다. 임시 DB 자동 테스트에서는 관리자 전용 RLS, 비관리자 수정 차단, 감사 기록 생성을 확인했다.

## 4. 공연장 위치 검증 근거

KOPIS에서 저장된 시설 `FC004482`는 **광복극장**, 주소 `서울특별시 종로구 성균관로 15-10 (명륜3가)`, 저장 좌표 `37.583886, 126.997156`이다. [인터파크 티켓의 광복극장 장소 정보](https://mticket.interpark.com/Place/Detail?placeCode=25000918)는 같은 주소와 지층을 표기한다. [공연장안전정보시스템](https://kossis.or.kr/web/sub/theater/result_view_safety.do?seq=479)은 같은 주소의 기존 등록 공연장을 **스튜디오 성균**으로 표기한다. 이는 주소의 교차 근거지만 시설 명칭 변경 이력이나 저장 좌표가 현재 광복극장 출입구를 정확히 가리키는지는 확인하지 못했다. 지도 좌표 대조를 완료하지 않았으므로 `location_status`를 변경하지 않았다.

## 5. 공연 공개 여부

`PF305934`는 계속 `draft`다. 게시·게시 취소를 수행하지 않았고 감사 기록도 생성하지 않았다. 주소와 좌표 검증, 관리자 계정, 감사 SQL 적용이 모두 끝난 뒤 관리자 화면에서 승인해야 한다.

## 6. 공개 API 및 UI 결과

현재 운영 DB의 게시 공연은 0건이다. 익명 RLS 조회도 0건으로 초안 비노출을 확인했다. Phase 3의 `/api/events` 목록·상세·지역·날짜·장르 검색과 기존 외부 KOPIS·문화정보 조회 코드는 변경하지 않았다. 실제 첫 공연의 카드·상세·달력 저장·찜 연동은 미게시 상태라 운영 환경에서 검증할 수 없었다. 기존 공개 API의 필터 및 노출 조건은 자동 테스트를 통과했다.

## 7. 전체 테스트 결과

`npm test`: **41/41 통과**. [관리자 테스트](../test/admin-events.test.js)에 사전·사후 SQL 게이트의 임시 DB 실행 검증을 추가했다. 미검증 장소 게시 차단, 좌표 없는 장소 검증 차단, 게시·취소·원본 검토 감사 기록, 비관리자 접근 차단을 포함한다. 운영 DB 테스트 행은 생성하지 않았다.

## 8. 남은 운영 작업

1. 사용자가 덕질달력 회원가입 화면에서 `tak3913@gmail.com`으로 가입하고 이메일 인증을 완료한다. 비밀번호와 인증 링크는 공유하지 않는다.
2. [사전 점검 SQL](../supabase/preflight_phase4b.sql)의 **모든 안전 플래그**를 운영 SQL Editor에서 확인한다. 하나라도 실패하면 감사 SQL을 적용하지 않는다.
3. 사전 조건이 일치하면 승인된 감사 SQL을 단일 트랜잭션으로 적용하고 [사후 점검 SQL](../supabase/postflight_phase4b.sql)을 확인한다.
4. 지정 Auth UUID에만 `event_admins` 권한을 부여하고 실제 관리자 세션과 비관리자 차단을 검증한다.
5. 광복극장 위치·좌표를 지도 및 시설 정보와 대조하고 관리자 검토를 마친 뒤에만 게시한다. 이후 공개 API와 사용자 UI를 검증한다.

대량 수집, 자동 스케줄러, Git 작업은 수행하지 않았다. 현재 서비스는 외부 API 경로로 계속 작동한다.
