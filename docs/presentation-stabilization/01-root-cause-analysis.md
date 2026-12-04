# 운영 스토리 503의 원인과 확인 범위

2026년 12월 3일에 Vercel 및 Supabase를 읽기 전용으로 확인했다.

| 증상 | 관찰 | 판단 |
| --- | --- | --- |
| 코스 탐색 실패 | 공개 목록 API는 200과 0건을 반환했다. | 공개 코스가 없는 운영 콘텐츠 문제다. 테스트 계정 코스는 목록에서 제외될 수 있다. |
| 방문 정책 미조회 | `voyages.visit_policy`가 42703을 반환했다. | 조회 대상 운영 DB에 애플리케이션이 기대하는 열이 없다. |
| 스토리 503 | `daylog_course_ratings` 조회는 PGRST205, 익명 스토리 RPC 조회는 PGRST202였다. Vercel API는 503이었다. | `routes/daylog-community.js`의 스토리 경로가 `daylog_course_story_journals`를 호출한다. REST에서 RPC가 검색되지 않는다. SQL 편집기에서 함수 존재 및 권한을 확인하면 미적용과 캐시 불일치를 구분할 수 있다. |
| 지도 미설정 | 공개 옵션에서 Kakao와 타일은 false, 경로 모드는 빈 배열이다. | 실제 공급자 지도·길찾기에 필요한 설정이 응답에 없다. |
| 중복 방문 사진 | 기존 예약은 업로드 UUID 재시도를 처리했지만 새 UUID에 같은 파일이 들어오면 새 행을 만들었다. | 다른 UUID의 동일 바이트 예약을 소유한 항해와 장소 범위에서 재사용하도록 고쳤다. |

운영 REST에서 Phase 1 코스, Phase 2 공개 리비전, Phase 3 항해·사진, Phase 4 프로필·일지, Phase 5 운영 플래그·설정, Phase 6 온보딩 필드를 조회했다. 세 사진 버킷은 비공개다. 익명 항해 테이블 및 Vercel 회원·관리자 API 접근은 401이다. 적용 원장 전체와 함수 정의, 스토리지 정책 목록은 DB 카탈로그로 확인해야 한다. 이 세션에서 SQL Editor 연결을 열 수 없어서 읽기 전용 점검 SQL을 첨부했다.

최신 로컬 `story.js`와 `editor.js`는 운영 파일과 바이트가 일치한다. Phase B에서 변경한 `app.js`와 `voyage.js`는 운영 응답과 다르다. [운영 조회 로그](logs/production-probe.log) · [읽기 전용 카탈로그 점검](database-preflight.sql)
