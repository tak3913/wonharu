# SAIL로 Phase 7 구현 및 검증

2026년 12월 2일 · `main`의 시작 커밋 `1fa01f7` · 시작 시 변경 사항 없음 · 격리 PostgreSQL과 Chrome에서 검증

## 7.0 기존 구조와 구현 순서

Express가 HTML과 API를 제공하고, 브라우저 모듈이 코스·지도·항해 화면을 구성한다. 기존 시스템은 코스 초안과 공개 리비전을 분리하고, 출항할 때 목적지와 개인 배를 항해에 복사한다. 코스 사진과 항해 사진은 서로 다른 비공개 Storage 버킷에서 관리하며 사진 응답 경로가 공개 범위와 권한을 확인한다. 기존 작성·게시 RPC, 인증, 일정, 조선소, PNG 저장을 그대로 사용했다.

지도 공급자와 좌표 도식을 먼저 정리하고, 편집기와 코스 상세에 연결했다. 그 다음 코스 미리보기와 항해일지를 하나의 재생기에 연결했다. 스토리 메타데이터와 평점은 별도 SQL로 추가하고, 격리 DB와 Chrome에서 공개 경계 및 기존 Phase를 검증했다.

## 7.1~7.9 구현 범위

| 범위 | 결과 |
| --- | --- |
| 지도 | 카카오 JavaScript SDK를 사용하도록 기존 어댑터를 확장했다. 지도와 마커 선택, 좌표 지정, 확대·축소, 현재 위치, 전체 맞춤, 검색 결과 및 사진 마커를 연결했다. SDK 또는 타일이 없으면 지리 좌표를 도식에 그리고, 좌표가 없는 장소는 방문 순서로 표시한다. OSRM 도보 경로가 없으면 점선 직선 연결과 안내를 표시한다. |
| 편집 | PC 좌측 편집 폼과 우측 지도, 모바일 지도·편집 모드와 높이 조절 패널, 고정 저장 UI를 추가했다. 장소와 사진의 순서 변경을 마우스·터치·버튼으로 지원한다. 검색 디바운스, 지도에서 선택한 좌표, 자동 저장과 충돌 복구, 공개 전 미리보기, 기존 공개 리비전을 연결했다. 코스 복제는 기존 진입점과 사진 소유권을 검토했으며 새 복제 기능은 출시 범위에서 보류했다. |
| 코스 상세 | 큰 사진, 요약, 지도, 장소별 타임라인, 출항으로 이어지도록 재배치했다. 이동수단·비용·소요 시간·난이도와 메뉴·팁은 등록된 값만 표시한다. 지도와 장소 선택이 동기화된다. 완료한 항해자가 평점을 남기며, 공개 항해일지와 같은 제작자의 다른 공개 코스를 볼 수 있다. 공개 항해일지를 후기 텍스트와 사진의 출처로 사용한다. |
| 항해 스토리 | 동일한 재생기로 코스 미리보기와 개인 배·스냅샷 기반 항해 다시보기를 제공한다. 출항, 도착, 미디어, 이동, 종료 장면을 재생한다. 경로 보간, 배 방향, 지나온 경로, 물결과 도착 효과, 배 중심·전체 경로 보기, 사진 움직임을 구현했다. 일시정지, 장소 이동, 속도, 전체 화면과 확장 대체 화면, 음소거, 공유 및 출항을 지원한다. 키보드와 모션 감소 설정을 적용한다. 재생 시간은 `story-config.js`에서 조정한다. |
| 방문과 항해일지 | 여행 후, 위치 권한 없이 장소 사진을 여러 장 등록할 수 있다. 실제 Storage 저장을 확인한 뒤 장소를 완료하며, 모두 기록되면 비공개 일지 초안을 만든다. 기존에 완료된 기록과 개인 배를 유지한다. 공개 스토리는 공개 일지 링크로 공유한다. 공개 코스의 계획 좌표만 공개 일지 경로에서 사용하며, 원본 코스가 비공개면 순서 도식으로 돌아간다. |
| 미디어 | 사진 업로드를 재사용했다. 재생기는 순서가 있는 사진과 영상, 영상 실패 시 대체 사진을 처리한다. 운영 환경에서는 기본 사진 모드다. `DAYLOG_STORY_VIDEO_ENABLED=0`으로 영상 재생을 닫아 둔다. 영상 업로드·변환·저장 및 소리 리소스 배포는 보류했다. |

## 새 데이터 구조와 SQL

- `20261207`은 새 항해의 사진 방문 정책과 GPS 플래그를 제공한다. 기존 수동 방문 기록을 유지한다. `20261208`은 신규 공개 코스 리비전의 `course_versions.snapshot.story`에 추천 소요 시간, 난이도, 장소별 메뉴·팁·이동수단을 저장한다. 공개 응답은 공개 리비전을 읽는다.
- `daylog_course_ratings`는 사용자와 코스 조합당 1~5점 한 건을 저장한다. 직접 테이블 접근을 차단한다. RPC가 완주·공개 상태·차단·계정 제한을 확인한다. 공개 일지의 사진 접근은 기존 Storage 경로와 공개 권한 검사를 사용한다.
- 운영 적용 순서는 [사진 방문 SQL](../../supabase/migrations/20261207_daylog_photo_visits.sql), [스토리·평점 SQL](../../supabase/migrations/20261208_daylog_course_story.sql)이다. 적용할 버전과 그에 맞는 웹 배포를 함께 준비한다.
- 되돌릴 때는 [스토리 롤백](../../supabase/rollback/20261208_daylog_course_story.sql), [사진 방문 롤백](../../supabase/rollback/20261207_daylog_photo_visits.sql) 순서로 실행한다. 저장된 평점·리비전·항해·사진을 보존하고 이전 RPC와 기본 동작을 복구한다. 격리 DB에서 전체 적용, 역순 롤백, 재적용을 확인했다.

## 지도 공급자와 설정

1. Kakao Developers에서 **카카오맵 사용 설정**을 활성화한다. **플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인**에 실제 운영 및 검수 도메인을 등록한다. 웹 공개용 JavaScript 키를 Vercel의 `DAYLOG_KAKAO_JS_KEY`에 설정한다. [카카오맵 시작 및 이용 정책](https://developers.kakao.com/docs/ko/kakaomap/common) · [JavaScript SDK 도메인 설정](https://developers.kakao.com/docs/ko/app-setting/app)
2. 주소 좌표 검색은 서버 환경에 `DAYLOG_VWORLD_KEY`와 발급 시 등록한 `DAYLOG_VWORLD_DOMAIN`을 설정한다. 별도 검색이 필요하면 운영자가 사용할 수 있는 전용 Nominatim에 `DAYLOG_NOMINATIM_URL`을 설정한다. 검색은 등록된 장소와 공공 데이터도 사용한다. 카카오 Local 검색 결과를 코스 저장 원본으로 사용하지 않는다. 독립적으로 선택한 지도 핀만 저장하며 카카오 경로 데이터는 수집하지 않는다. [카카오 Local 저장 안내](https://devtalk.kakao.com/t/api/151963/2) · [사용자가 직접 선택한 지도 좌표](https://devtalk.kakao.com/t/sdk-android-sdk-1651865/152806/5) · [경로 저장 안내](https://devtalk.kakao.com/t/rest-api/152712/2)
3. 실제 도보 경로에는 foot 프로필로 운영되는 OSRM의 기본 URL을 `DAYLOG_OSRM_URL`에 설정한다. 스토리에 배경 타일을 표시하려면 사용 권한이 있는 HTTPS XYZ 타일을 `DAYLOG_MAP_TILE_URL`에 등록한다. 자동차·대중교통은 코스 추천 이동수단으로 표시하며 경로 계산은 도보만 지원한다. 카카오 문서에는 도보와 대중교통 API도 등재되어 있다. [카카오 지도 REST API](https://developers.kakao.com/docs/ko/kakaomap/rest-api) · [OpenStreetMap 타일 이용 정책](https://operations.osmfoundation.org/policies/tiles/)
4. OSRM 성공 응답은 서버 인스턴스에서 최대 5분·128건 보관한다. 같은 진행 중 요청을 공유한다. 로그인 사용자별 분당 검색 30회, 주소 변환 15회, 경로 40회로 제한한다. 서버 인스턴스당 외부 도보 요청 분당 120회와 동시 8건 상한을 적용한다. `GET /api/daylog/map/usage`는 관리자에게 인스턴스별 수치를 반환한다. 전체 앱 할당량은 공급자 대시보드에서 확인한다.

## 미디어와 예상 비용

- 기존 사진 한도는 코스 장소당 3장, 항해 장소당 5장, 저장용 WebP 파일당 2 MiB다. 항해 기본 계정 한도는 100장·100 MiB이며 기존 운영 설정을 사용한다. 브라우저는 사진을 WebP로 다시 인코딩한다. 서버는 변환된 파일의 구조·크기와 사진 소유권을 검증한다. 사진 표시 및 스토리 미디어는 필요한 시점에 요청한다.
- 영상 출시 전에는 업로드용 서명 URL, 비공개 버킷, 서버 측 바이트·길이·해상도 검증, 최종 확정 전 격리, 사용자별 용량 및 실패 파일 정리를 마련해야 한다. 장소당 영상 1개, 최대 15초 및 720p는 제안값이다. 영상만 올리는 경우에는 방문 완료가 되지 않는 정책을 유지한다. Vercel 기본 함수 payload는 4.5 MB이며, 대용량 인바운드는 별도의 베타 설정이다. [Vercel 함수 제한](https://vercel.com/docs/functions/limitations) · [Vercel 대용량 요청 베타](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)
- Supabase Free는 Storage 1 GB, 캐시 전송량 5 GB, 비캐시 전송량 5 GB, 파일 50 MB 상한을 각각 제공한다. 사진 20장 × 300 KB라면 항해 1건 약 6 MB, 저장 약 166건, 비캐시 전송 기준 완전 재생 약 833회/월에 해당한다. 기존 DB·Storage 전송과 재요청을 빼기 전의 추정이다. 이 한도 안의 Supabase 요금은 월 0달러다. [Supabase 요금](https://supabase.com/pricing) · [전송량](https://supabase.com/docs/guides/storage/serving/bandwidth) · [파일 제한](https://supabase.com/docs/guides/storage/uploads/file-limits)
- 카카오맵 첫 활성화 앱에는 현재 일일 Web SDK 30만 건, Local 주소·키워드 검색 각각 10만 건, 도보·대중교통 경로 각각 1천 건의 무료 한도가 안내된다. 월간 공통 한도도 적용된다. 전용 OSRM, 타일 호스팅, 상용 공급자 비용은 실제 구성에 따라 달라진다. 비즈월렛이나 유료 API는 활성화하지 않았다. [카카오 쿼터 표](https://developers.kakao.com/docs/ko/getting-started/quota)

## 검증 결과와 운영 상태

- `npm run build`, `npm run test:ci` 통과. 자동화 테스트는 113개를 통과했다. Chrome Phase 1~6, GPS 없는 사진 방문 흐름, 지도 어댑터, 스토리 재생기, Phase 7 통합을 실행했다.
- 지도 Chrome 테스트는 카카오 SDK 대역, 좌표 선택, 단일 인스턴스와 이벤트 정리, OSRM 응답·실패 대역, 관리자 호출 한도를 검증했다. 스토리 테스트는 실제 Chrome의 로컬 WebM 재생과 실패 대체 이미지, 사진과 동영상 순서, 지도 배 이동, 일시정지, 배속, 모션 감소 설정, 확장 및 정리를 확인했다.
- 통합 Chrome에서는 편집·상세·스토리를 320, 375, 390, 430, 768, 1024, 1280, 1440px에서 확인했다. 자동 완료와 비공개 사진의 인증 요청, 공개 후 다시보기와 평점을 검증했다. 물리적 저사양 휴대폰 장시간 프로파일링, 실제 카메라, 실제 타일 로딩 지연은 검수 대상이다.
- 운영 Supabase와 현재 Vercel의 설정 응답을 읽기 전용으로 조회했다. 운영의 사진 방문 열은 `42703`, 스토리 평점 테이블은 `PGRST205`를 반환했다. 공개 지도 설정에 카카오 키와 타일이 없었고, 로컬 지도·검색·경로 공급자 설정도 비어 있다. 실제 카카오·VWorld·전용 Nominatim·OSRM 요청은 공급자 설정 후 검증해야 한다.
- 운영 배포와 SQL 변경은 승인 후에 진행한다. 지도 도메인 설정, 두 SQL 적용, 승인된 계정으로 사진 저장·공개 범위와 실제 지도 요청 검수, 요금과 할당량 확인이 남아 있다.

## 스크린샷

| 화면 | PC | 모바일 |
| --- | --- | --- |
| 코스 편집 | [기본 정보와 지도](screenshots/desktop-editor.png) | [장소 편집과 지도](screenshots/mobile-editor.png) |
| 코스 상세 | [대표 이미지와 코스 요약](screenshots/desktop-course.png) | [코스 상세](screenshots/mobile-course.png) |
| 스토리 | [출항](screenshots/desktop-story-intro.png) · [도착](screenshots/desktop-story-arrival.png) · [사진](screenshots/desktop-story-photo.png) · [이동](screenshots/desktop-story-travel.png) · [미디어 없는 장소](screenshots/desktop-story-empty.png) | [전체 화면](screenshots/mobile-story.png) · [종료](screenshots/mobile-story-outro.png) |
| 항해와 일지 | [항해일지](screenshots/desktop-journal.png) · [나의 다시보기](screenshots/desktop-private-replay.png) | [항해 진행](screenshots/mobile-voyage-progress.png) · [공개 다시보기](screenshots/mobile-public-replay.png) |

스크린샷은 격리 환경의 데이터와 지도 도식으로 촬영했다.

[Chrome 스토리 재생 녹화 GIF](screenshots/story-playback.gif). 재생 속도 2배로 촬영했다. `scripts/verify-daylog-phase7.js` 실행 시 `DAYLOG_STORY_RECORD_DIR`를 지정하면 재생 프레임을 저장한다.

## 변경 파일

- 지도 및 API. `lib/daylog-places.js`, `public/js/daylog/map.js`, `routes/daylog-api.js`, `routes/daylog-voyages.js`, `routes/daylog-community.js`, `.env.example`.
- 화면·재생기. `public/js/daylog/app.js`, `public/js/daylog/editor.js`, `public/js/daylog/voyage.js`, `public/js/daylog/story.js`, `public/js/daylog/story-config.js`, `public/js/daylog/story-launch.js`, `routes/daylog.js`, `public/css/daylog-editor.css`, `public/css/daylog-story.css`, `public/css/story.css`.
- 데이터와 테스트. 위 SQL 네 파일, `scripts/daylog-test-database.js`, `scripts/daylog-browser-fixture.js`, `scripts/verify-daylog-phase2.js`, `scripts/verify-daylog-phase7.js`, `scripts/verify-daylog-map.js`, `scripts/verify-daylog-story.js`, `test/daylog-course-story.test.js`, `test/daylog-maps.test.js`, `test/daylog-story.test.js`.
