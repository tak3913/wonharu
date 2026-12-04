# 마이그레이션 결과

**운영에 실제 적용한 SQL은 0건이다.** 운영 SQL 카탈로그와 적용 원장을 확보하고 복원 가능성을 확인한다는 조건을 아직 충족하지 못했다.

| 운영 관찰 | 2026-12-03 결과 | 적용 후 확인 항목 |
| --- | --- | --- |
| Phase 1~6 | 코스·리비전·항해·사진·프로필·일지·운영 설정·온보딩 REST 표식 200. | 원장, 함수 정의, 권한과 RLS, Storage 정책을 실제 SQL 카탈로그로 대조. |
| 사진 방문 | `voyages.visit_policy` 400 / 42703. | 열 기본값·제약 및 RPC 확인. 기존 항해는 legacy, 새 출항은 photo. |
| 스토리·평점 | 평점 테이블 404 / PGRST205, 공개 스토리 RPC 404 / PGRST202, Vercel 스토리 API 503. | 코스가 있는 경우 200, 미존재 코스 404, 완주자만 평점과 계정 경계 확인. |
| 사진 중복 방지 | 새 SQL과 Phase B 코드 미반영. | 예약 RPC가 service_role에만 열려 있고 재등록 시 사진 1장 유지 확인. |
| 권한 | 비로그인 항해 테이블, 회원·관리자 API 401. Storage 버킷 3개 비공개. | RLS와 버킷 정책 원문 및 사용자 간 읽기·수정 차단 확인. |

[운영 읽기 로그](logs/production-probe.log) · [읽기 전용 카탈로그 SQL](../presentation-stabilization/database-preflight.sql)

적용 후보는 운영 카탈로그에서 실제 누락을 확인한 뒤에만 아래 순서를 따른다.

1. [20261207 사진 방문 정책](../../supabase/migrations/20261207_daylog_photo_visits.sql)
2. [20261208 스토리·평점](../../supabase/migrations/20261208_daylog_course_story.sql)
3. [20261209 사진 중복 예약](../../supabase/migrations/20261209_daylog_photo_retry.sql)

같은 조건에서 복원한 최신 API 데이터 321행은 순차 적용, 역순 롤백, 재적용 과정에서 일치했다. 실제 운영의 행 수·권한·Storage는 적용 직전 기준과 적용 후 값을 비교한다. 운영 데이터에 영향이 있는 롤백은 별도로 결정한다. [적용 절차](../presentation-stabilization/03-database-migration-plan.md)
