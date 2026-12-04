# 운영 SQL 적용, 백업, 롤백

운영 적용 후보는 다음 세 파일이다. 승인 후 SQL Editor에서 실제 카탈로그와 원장을 조회하고 순서를 확정한다.

| 순서 | 파일 | 적용 범위 |
| --- | --- | --- |
| 1 | [20261207 사진 방문](../../supabase/migrations/20261207_daylog_photo_visits.sql) | `voyages.visit_policy`, `voyage_stops` 검증 조건, `daylog_settings` GPS 플래그 허용. 항해 상세·방문·완료 RPC와 사진 예약·확정·삭제·순서 RPC. |
| 2 | [20261208 코스 스토리](../../supabase/migrations/20261208_daylog_course_story.sql) | `daylog_course_ratings` 및 RLS. 공개 리비전 스토리 메타데이터. 코스 저장·내용, 공개일지 RPC와 스토리 요약·평점 RPC. |
| 3 | [20261209 사진 재시도](../../supabase/migrations/20261209_daylog_photo_retry.sql) | 서비스 역할 전용 예약 RPC. 기존 업로드 계약과 RLS를 유지한다. PostgREST 재로딩 알림을 보낸다. |

1. 운영 Supabase 프로젝트, 현재 Vercel 배포 식별자, [카탈로그 점검](database-preflight.sql)과 마이그레이션 원장을 확인한다. SQL Editor로 수동 적용했던 이력이 있다면 원장과 실제 서명을 대조한다. Phase 1~6의 실체가 확인되어야 위 순서를 적용한다.
2. 변경 시각 직전에 DB 전체의 복원 지점을 확보한다. Supabase 백업 또는 승인된 DB 자격증명으로 암호화된 외부 위치에 역할·스키마·데이터와 마이그레이션 이력을 따로 덤프한다. 세 이미지 버킷에서 원본 파일도 백업한다. DB 백업에는 객체 메타데이터만 들어간다. [DB 백업과 복원](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) · [Storage 파일 내려받기](https://supabase.com/docs/guides/storage/management/download-objects)
3. 격리 복원을 확인하고 SQL 적용을 승인받는다. 미적용 파일만 개별 트랜잭션으로 적용한다. `20261207`과 `20261208`은 그대로 다시 실행하면 함수 생성·이름 변경에서 실패할 수 있다. 오류 시 트랜잭션을 되돌린 뒤 카탈로그와 원장을 다시 읽고 다음 파일을 판단한다. `20261209`는 격리에서 두 번 연속 적용했다.
4. 카탈로그에 함수가 있지만 REST에서 PGRST202 또는 PGRST205가 계속 보이면 함수 서명, 실행 권한과 공개 스키마를 확인한다. 적용 승인 범위 내에서 필요할 때 `NOTIFY pgrst, 'reload schema';`를 실행한 뒤 REST를 다시 조회한다.
5. 스토리의 유효 형식 미존재 경로는 404여야 한다. 승인된 공개 코스는 스토리 200이어야 한다. 사진 RPC의 서비스 전용 권한을 확인하고 Vercel 배포를 별도 승인받는다. 실제 계정으로 반복 시나리오를 실행한다.

SQL이 기존 사용자 행을 삭제하지 않는다. 기존 항해의 기록 방식은 legacy로 보존되고, 새 항해에는 photo 기본값이 적용된다. 스토리 SQL은 RPC 이름을 바꾸고 새 래퍼를 생성하므로 적용 중 잠금 대기와 캐시 반영 시간을 고려한다.

되돌릴 때는 직전 Vercel 버전을 복구하고, 필요한 SQL만 [09](../../supabase/rollback/20261209_daylog_photo_retry.sql) → [08](../../supabase/rollback/20261208_daylog_course_story.sql) → [07](../../supabase/rollback/20261207_daylog_photo_visits.sql) 역순으로 실행한다. 기존 행·사진·평점·완료 시각을 보존한다. 새 RPC와 접근 경로는 적용 전 상태로 돌아가므로 스토리·사진 UX 재검수가 필요하다. DB 전체 복구는 이후 변경도 잃을 수 있으므로 별도 결정으로 남긴다.

12월 1일 운영 백업의 격리 복원에서 기존 44개 테이블 320행을 대조했다. Phase 5·6을 거쳐 세 파일을 적용, 롤백, 재적용했을 때 기존 행을 보존했다. 백업 자체에 공개 코스가 없으므로 실제 코스와 사진이 쌓인 경우는 별도의 격리 단위·Chrome 검증으로 보완했다. 이 백업은 12월 3일 운영 복원 지점을 대체하지 않는다. [격리 백업 확인 로그](logs/backup.log)
