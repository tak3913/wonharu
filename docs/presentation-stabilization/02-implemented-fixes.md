# 코드에 반영한 안정화 작업

| 변경 | 사용자에게 보이는 결과 | 변경 파일 |
| --- | --- | --- |
| 사진 업로드 중복 방지 | 같은 항해·같은 장소의 동일 내용 사진은 새 업로드 ID여도 기존 파일을 재사용한다. 다른 장소에는 같은 파일을 사용할 수 있다. | `routes/daylog-voyages.js`, `public/js/daylog/voyage.js`, `supabase/migrations/20261209_daylog_photo_retry.sql` |
| 스토리 후기 및 평점 복구 | 후기 요청이 실패하면 실패 안내와 다시 불러오기 버튼이 보인다. 코스와 사진 스토리는 상세 화면에서 계속 이용할 수 있다. | `public/js/daylog/app.js` |
| 격리 발표 검수 흐름 | `npm run review`로 Phase 7 검수 허브, 공개 코스 5건, 공개 일지 1건, 진행 중 항해 1건을 연다. 사진 등록과 자동 완료에 실제 SQL을 사용한다. | `scripts/daylog-review-server.js`, `scripts/daylog-presentation-courses.js` |
| 재현과 복구 | 새 DB, 기존 DB, 운영 REST, 다계정 Chrome 재실행 경로를 준비했다. | `scripts/daylog-browser-fixture.js`, `scripts/daylog-test-database.js`, `scripts/restore-daylog-backup.js`, `test/daylog-photo-visits.test.js`, 이 디렉터리의 검수 스크립트와 SQL |

사진 예약은 기존 Storage 업로드와 바이트 비교, 준비 확정, 항해 행 잠금을 사용한다. 기존 예약 RPC 시그니처와 동작을 유지해 이미 배포된 코드도 호출할 수 있다. 새 RPC가 스키마 캐시에 없는 경우에는 기존 예약으로 진행한다. 중복 방지를 확인하는 배포 후 검수가 따로 필요한 이유다. 기존 중복 사진은 그대로 보존된다. 파일 내용이 달라지도록 다시 인코딩한 사진은 새 파일로 취급한다.

GPS 권한 없이 새 웹 항해를 완료하는 흐름, 미래 GPS 기능 플래그, 기존 소유권·RLS 검사를 재사용했다. [회귀 결과](06-regression-test-results.md)
