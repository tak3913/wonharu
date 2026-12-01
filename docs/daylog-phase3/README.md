# DAYLOG Phase 3 검증 보고서

## Phase 2 사전 확인

기존 Express, Supabase Auth, 코스 스냅샷 및 지도 어댑터를 확인했다. Phase 1과 Phase 2 코스 SQL은 운영에 적용되어 있다. 읽기 전용 운영 호출에서 공개 코스 조회는 HTTP 200을 반환했고 코스는 0개였다. Phase 3 항해일지 함수는 조회되지 않았다. 이번 작업에서 운영 DB에 SQL을 실행하지 않았다. [Phase 2 검증 보고서](../daylog-phase2/README.md)

## 구현 기능

- 기본 배는 계정당 한 척이다. 마이로그에서 이름과 오션 블루 또는 클라우드 화이트 디자인을 설정한다. 항해에는 시작 당시의 배 이름과 디자인을 남긴다.
- 코스 상세와 마이로그에서 항해를 시작한다. 사용자가 소유한 비공개 코스와 장소가 2곳 이상인 초안도 사용할 수 있다. 공개본이 있는 코스는 해당 버전을 사용한다. 동일한 계정의 진행·중단 항해는 한 건이다. 다시 탐험할 수 있다.
- 항해 화면은 목적지 목록, 상태별 마커, 진행률과 개인 배를 표시한다. 항해 지도와 좌표 지도 사이를 전환할 수 있다. 좌표 지도에서는 실제 경로 응답이 없으면 직선을 표시한다. 모바일에서는 현재 목적지와 방문 완료 버튼이 지도보다 먼저 나온다.
- 방문 순서는 선택할 수 있다. 방문 완료, 건너뛰기, 방문 전 상태로 수정할 수 있고 글을 자동 저장한다. 위치 확인은 방문 시 사용자가 선택할 때만 요청한다. 권한을 거부해도 방문은 기록한다.
- 장소 사진을 카메라나 파일로 추가하고, 업로드 전 미리보기, 진행률, 재시도, 순서 변경 및 삭제를 사용할 수 있다.
- 목적지를 모두 방문하거나 건너뛰면 항해를 완료할 수 있다. 방문한 장소, 중단 시간을 제외한 항해 시간, 사진과 완료 스탬프를 표시한다. 건너뛴 목적지가 있으면 부분 탐험이다.
- 완료하면 비공개 항해일지를 만든다. 제목·소개·대표 사진을 수정하고 공개 전 미리보기를 볼 수 있다. 공개 상세에는 공유 URL과 Open Graph 이미지가 있다. 정확한 방문 시각, 인증 결과 및 좌표는 공개 응답에서 제외한다.
- 홈에 이어서 항해하기를 표시하고 마이로그에 배, 진행·예정·완료 항해, 일지와 기존 코스 탭을 제공한다. 인기순은 좋아요 수, 저장 수, 공개된 코스 버전에 대한 전체 완주 수를 각각 한 점으로 합산한다. 부분 탐험과 포기한 항해는 완주 수에서 제외한다.

## DB와 사진 권한

[Phase 3 SQL](../../supabase/migrations/20261203_daylog_voyages.sql)은 Phase 1과 Phase 2 뒤에 적용한다. `user_boats`, `voyages`, `voyage_stops`, `voyage_photos`, `voyage_journals`를 추가한다. 목적지의 방문 기록은 `voyage_stops`에 함께 두고, 완주 통계는 `voyages.outcome`을 집계한다. 항해 완료와 일지 생성은 한 트랜잭션이다.

신규 테이블에 RLS를 설정한다. 일반 역할은 테이블에 직접 접근할 수 없다. 앱이 사용하는 DB 함수는 소유권, 상태 전이, 리비전과 요청 ID를 검증한다. 사용자당 진행·중단 항해 한 건은 부분 고유 인덱스로 보장한다.

참가자 사진은 별도의 비공개 `daylog-voyage-photos` 버킷에 저장한다. 서버는 DB에서 소유자 또는 일지 공개 여부를 확인한 뒤 서비스 역할로 사진을 제공한다. 비공개 전환 뒤에는 익명 상세와 이미지 요청을 모두 차단한다. 사진은 장소당 5장, 사용자당 100장과 100 MiB까지다. 이미지는 최대 1600px, 2 MiB WebP로 다시 인코딩한다. 서버도 크기와 형식을 검사하고 EXIF 또는 XMP가 포함된 WebP는 거부한다.

### 원본 코스와 위치 보존

코스가 변경되어도 기존 항해는 시작 시점의 장소와 순서를 유지한다. 공개 버전이 있으면 `course_versions`를 참조하고, 초기 초안으로 시작한 경우에는 항해 목적지에 필요한 정보를 스냅샷으로 저장한다. 일정은 등록 날짜를 기록하고 당시 코스 버전이 일치하면 일정의 예상 시간을 사용한다.

원본 코스 사진과 Storage 경로는 항해에 복제하지 않는다. 원본 작성자가 사진을 삭제하거나 코스를 비공개·보관으로 전환해도 참가자 자신의 사진과 기록은 남는다. 원본 코스가 비공개면 공개 항해일지의 원본 링크를 숨긴다.

위치 확인의 기본 반경은 150m이고 기기 정확도 상한은 75m다. 목적지와의 거리와 기기 정확도의 합이 반경 안에 있을 때 확인 완료로 기록한다. 서버는 위치 확인 결과만 저장한다. 브라우저에서 받은 값이므로 방문을 보증하는 수단으로 사용하지 않는다.

### 오프라인 범위

방문·건너뛰기 상태와 글을 계정별 로컬 저장소에 보관한다. 연결이 돌아오면 다시 저장한다. 서버 리비전이 다르면 어느 기록을 사용할지 선택할 수 있다. 앱이 이미 열려 있어야 오프라인에서 입력할 수 있다. 사진 재시도는 현재 탭에 파일이 보관된 동안 가능하다. 탭을 닫은 뒤 사진 파일을 다시 선택해야 하며, 진행 중인 업로드가 서버에 남았다면 항해 화면에서 취소할 수 있다.

## 스크린샷

격리 계정과 테스트용 사진으로 촬영했다. 좌표 지도 캡처에는 테스트 OSRM 응답을 사용했다.

| 화면 | 스크린샷 |
| --- | --- |
| 개인 배 | [배 설정](screenshots/desktop-boat.png) |
| 항해 진행 | [PC](screenshots/desktop-voyage.png) · [모바일](screenshots/mobile-voyage.png) |
| 항해 지도와 좌표 지도 | [항해 지도](screenshots/desktop-story-map.png) · [실제 지도 모드](screenshots/desktop-geographic-map.png) |
| 목적지 방문과 사진 | [방문 기록](screenshots/desktop-visit.png) · [사진 업로드](screenshots/desktop-photo-upload.png) |
| 항해 완료 | [완료 화면](screenshots/desktop-voyage-completed.png) |
| 항해일지 | [미리보기](screenshots/desktop-journal-preview.png) · [공개 PC](screenshots/desktop-public-journal.png) · [공개 모바일](screenshots/mobile-public-journal.png) |
| 마이로그 | [항해일지 목록](screenshots/desktop-my-log.png) |

## 검증 결과

- Phase 2 기준 94개와 신규 테스트 2개를 포함해 `npm test` 96개를 통과했다. 빌드와 JavaScript 구문 검사를 실행했다.
- Phase 2 Chrome 테스트에서 코스 편집·공개, 반응, 일정과 공유를 다시 확인했다. Phase 3 Chrome 테스트에서는 세 계정으로 코스 등록, 항해, 사진 실패 후 재시도, 위치 권한 거부, 오프라인 방문 저장, 중단·재로그인·재개, 일지 공개 및 원본 코스 이동을 확인했다.
- PostgreSQL과 HTTP에서 다른 사용자의 항해·사진 접근, 완료 항해 수정, 익명의 비공개 일지 접근을 차단했다. 중복 시작·방문·완료, 사진 개수 제한, 원본 코스 수정과 비공개, 일지 비공개 후 공개 이미지 요청을 검증했다.
- 1920, 1440, 1280, 1024, 768, 430, 390, 375px에서 항해와 공개 일지를 검사했다. Chrome에서 2·4·8·12개 마커가 겹치지 않는지와 동작 줄이기 설정을 검증했다. 배 이동은 CSS transform으로 처리한다.

```sh
npm run build
npm test
node scripts/verify-daylog-phase2.js
node scripts/verify-daylog-phase3.js
```

Chrome 검증은 실제 Express 코드와 격리 PostgreSQL을 사용한다. Auth, Storage 및 OSRM은 테스트 응답을 사용한다. Chrome 경로가 기본값과 다르면 `CHROME_PATH`를 설정한다. 캡처 저장 폴더는 `DAYLOG_SCREENSHOTS`로 바꿀 수 있다.

## 운영 체크리스트

| 항목 | 상태 |
| --- | --- |
| Phase 1·2 코스 SQL | 운영 적용과 공개 코스 조회 응답 확인 |
| Phase 3 SQL | 격리 DB 적용 완료. 운영 미적용 |
| 운영 Auth와 Storage | 실제 계정의 업로드 및 공개·비공개 이미지 검증 대기 |
| 서버 환경변수 | 로컬에서 서버용 서비스 역할 키 설정 확인. 배포 환경은 확인 대기 |
| 지도 공급자 | 로컬에 Nominatim, OSRM 및 타일 주소가 없음. 공급자 결정과 이용 조건 확인 대기 |
| 배포 | Phase 3 웹 앱 배포 미실행 |

Phase 4에서 배 꾸미기와 업적 기능을 개발할 수 있다. Phase 3 운영 공개는 신규 SQL 적용 및 실제 계정 간 검증이 끝난 뒤 진행한다.

## 변경 파일

| 영역 | 파일 |
| --- | --- |
| 데이터베이스 | `supabase/migrations/20261203_daylog_voyages.sql` |
| 서버 | `routes/daylog.js`, `routes/daylog-api.js`, `routes/daylog-voyages.js`, `lib/supabase.js`, `lib/daylog-image.js` |
| 브라우저 | `public/js/daylog/app.js`, `config.js`, `editor.js`, `image.js`, `map.js`, `voyage-map.js`, `voyage.js` |
| 화면 | `public/css/daylog-voyage.css`, `public/assets/daylog/personal-boat.svg` |
| 인증 | `public/js/auth-client.js` 및 빌드 결과 `auth.bundle.js`, `auth-callback.bundle.js`, `admin.bundle.js` |
| 검증 | `test/daylog-voyages.test.js`, `scripts/daylog-test-database.js`, `scripts/daylog-browser-fixture.js`, `scripts/verify-daylog-phase2.js`, `scripts/verify-daylog-phase3.js` |
| 보고 | `docs/daylog-phase3/README.md`, `docs/daylog-phase3/screenshots/` |
