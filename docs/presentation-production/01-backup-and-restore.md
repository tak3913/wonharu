# 현재 운영 백업과 격리 복원

2026년 12월 3일 **17:39:01~17:39:06 KST**에 운영 `rpfdfdmlnocpfvnvsmuk`의 복구 사본을 만들었다. Vercel의 공개 Auth 설정이 같은 Supabase 주소를 가리키는 것을 확인했다. 저장 위치는 프로젝트의 Git·Vercel 제외 폴더 `backups/phase-c-api-recovery-20261203T083900Z/`다. 디렉터리 모드는 700, 파일은 600이다.

| 범위 | 내보낸 내용 | 복원 검증 |
| --- | --- | --- |
| REST 접근 가능 관계 | 복구 파일 49개 관계, 321행. 코스 1행, 공개 코스 0개, 항해·사진·일지 각 0행. 행사·장소 각 43행. | 기존 운영 스키마 사본에 Phase 5·6을 적용해 만든 격리 PostgreSQL에 복원했다. 공개 데이터 전 행 일치, 외래 키 71개 재검증. |
| Auth | 관리자 API의 계정 프로필 1개. | 격리 사용자 외래 키를 복원했다. 비밀번호 해시, 세션, Auth 전역 설정 및 공급자 설정은 미포함. |
| Storage | 비공개 버킷 3개의 설정과 파일 목록. 세 버킷의 실제 파일은 0개. | 버킷을 격리 DB에 복원했다. 운영 SQL의 `storage.objects`와 전체 Storage 정책은 카탈로그 확인이 필요하다. |
| DB 구조 | REST API의 OpenAPI 인터페이스. | 운영 카탈로그, 실제 함수 본문·역할/GRANT·RLS 전체 및 마이그레이션 원장은 이 사본에 포함되지 않는다. |

테이블별 정확한 행 수와 해시는 [API 내보내기 요약](logs/recovery-export.log)에 있다. 복구 사본을 격리 DB에 읽고 적용 후보 07→08→09, 역순 롤백, 재적용 후 기존 공개 행이 일치했다. 이 검증은 현재 행과 이전에 검증된 스키마를 조합한 복구 증거다. 운영 DB의 실제 전체 복원 지점은 별도로 확보해야 한다. [복원 결과](logs/recovery-restore.log)

## SQL 카탈로그까지 백업하는 방법

- 운영 Dashboard의 SQL Editor에서 [읽기 전용 논리 내보내기](database-export.sql)를 실행한다. 결과를 JSON으로 내보내고 `backups/` 아래에만 보관한다. 운영 사용자 식별 정보와 인증 해시가 포함될 수 있다. 이 쿼리는 API에 노출된 표 목록을 기준으로 작성했다. `missingPublicTables`가 비어 있지 않으면 해당 테이블을 추가로 확보한다.
- DB 접속을 제공할 수 있으면 Free에서 Supabase SQL 연결 또는 Session pooler를 사용해 `pg_dump`로 공개 스키마, Auth 데이터, Storage 메타데이터와 적용 원장을 내보낸다. 일관된 복원 지점을 확보하고 격리 DB에 복원해 현재 스키마와 비교한다. 비밀번호는 채팅이나 코드에 남기지 않는다. [Supabase 백업](https://supabase.com/docs/guides/platform/backups) · [백업 및 복원 절차](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- SQL 백업은 원본 Storage 파일을 포함하지 않는다. Storage API 사본의 개수와 최신 SQL 메타데이터를 함께 확인한다. [Storage 객체 내려받기](https://supabase.com/docs/guides/storage/management/download-objects)

SQL Editor 새 탭의 운영 프로젝트 로그인은 확인됐다. Chrome이 Apple Events JavaScript 요청을 권한 오류로 거부했고 macOS 접근성 입력도 비활성화 상태다. 로컬에는 운영 DB 연결 자격증명과 Supabase CLI 로그인도 확인되지 않았다. 이 제한으로 운영 SQL 전체 내보내기와 복원은 미완료다.
