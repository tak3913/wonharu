# 자동화와 Chrome 재검증

| 구분 | 결과 | 증거 |
| --- | --- | --- |
| Vercel 빌드와 같은 명령 | 로컬 Node 24.22.0에서 `npm run build`, `npm run test:ci` 통과. 유닛·통합 113/113. Vercel의 지정 런타임은 Node 26.x다. | [빌드](logs/build.log) · [자동화](logs/unit.log) |
| 기존 Chrome 시나리오 | 브랜드 및 Phase 1~7, GPS 없는 사진 방문, 지도, 스토리 상영 10/10. | [브랜드](logs/verify-sailro.log) · [P2](logs/verify-daylog-phase2.log) · [P3](logs/verify-daylog-phase3.log) · [P4](logs/verify-daylog-phase4.log) · [P5](logs/verify-daylog-phase5.log) · [P6](logs/verify-daylog-phase6.log) · [P7](logs/verify-daylog-phase7.log) · [사진](logs/verify-daylog-photo-visits.log) · [지도](logs/verify-daylog-map.log) · [스토리](logs/verify-daylog-story.log) |
| A 문화생활 탐색 | 운영 Chrome 두 번. 행사 유형·전시 상세·달력 등록, 중복 방지와 브라우저 재로딩을 확인했다. | [1차](logs/live-1.log) · [2차](logs/live-2.log) |
| B 다른 사람의 하루를 항해 | 격리 Chrome 두 번. 후기 조회 실패 후 재시도, 스토리 재생, GPS 거부, 역순 사진 등록, 같은 장소 동일 사진 재시도, 재로그인, 완료·일지·마이로그·도감 및 다른 사용자 접근 차단. | [1차](logs/voyage-1.log) · [2차](logs/voyage-2.log) |
| C 나만의 코스 제작 | B와 같은 두 실행. 4개 장소, 대표·장소 사진, 순서 변경, 초안 다시 열기, 공개 후 다른 계정 열람. 기존 P2는 비공개와 보관도 검증했다. | [P2](logs/verify-daylog-phase2.log) · [통합 시나리오](verify-voyage.mjs) |
| D 나만의 배 | B와 같은 두 실행. 배 이름, 프리셋, 선체 색상을 저장하고 조선소 재로딩과 출항 스냅샷에서 유지 확인. | [통합 시나리오](verify-voyage.mjs) |
| 기존 DB와 신규 DB | 신규 격리 DB는 전체 테스트로 검증했다. Phase 6에 미리 만든 항해와 기존 Storage 기록을 순차 적용 뒤 확인했다. 08·07 역순 롤백 뒤 다시 적용하고 평점·일지를 확인했다. 09는 두 번 적용 및 롤백을 실행했다. 기존 항해 스냅샷과 동일 사진 재시도 후 보상·완료 시각 유지도 단위 테스트에서 검증했다. | [자동화](logs/unit.log) · [운영 백업 복원](logs/backup.log) |

12종 브라우저 검증을 실행했다. A와 통합 B~D를 한 번씩 추가로 반복해 총 14번 실행했다. 지도 SDK와 경로, 로그인, Storage의 격리 테스트는 실제 외부 서비스 자격증명 없이 동작한다. 운영 핵심 항해의 쓰기 검수는 스키마·배포·시연 계정을 승인받은 뒤 수행한다.

실제 브라우저 증거. [PC 공개 코스 상세](screenshots/four-stop-detail.png) · [모바일 자동 완료](screenshots/four-stop-complete-mobile.png) · [업적](screenshots/four-stop-achievements-mobile.png) · [운영 행사 상세](screenshots/live-culture-detail.png)
