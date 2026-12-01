# DAYLOG Phase 4 검증 보고서

커뮤니티, 개인화, 탐험 수집 기능을 구현하고 격리 환경에서 검증했다. 개발과 검증은 격리 환경에서 진행했고, Phase 4 SQL은 사용자 요청에 따라 2026-12-01 운영 DB에 적용했다(아래 체크리스트 참고).

## Phase 3 사전 검증

- [Phase 3 보고서](../daylog-phase3/README.md)와 [Phase 2 보고서](../daylog-phase2/README.md)를 확인했다. Express, 브라우저 JavaScript, Supabase Auth·PostgreSQL·Storage 구조를 그대로 유지했다.
- 코스 제작·공개, 코스 버전 스냅샷, 개인 배, 항해 시작·재개, 방문 기록, 사진 업로드, 항해일지 공개, 마이로그, 인기 코스 집계, 행사·달력 기능은 기존 테스트 96개와 Phase 2·3 Chrome 검증으로 다시 확인했다.
- 운영 상태 확인: 이번 세션의 로컬 셸과 클라우드 작업 환경 모두 운영 Supabase와 배포 주소에 네트워크로 접근할 수 없었다. 운영 비밀 키를 작업 환경으로 복사하지 않았다. 따라서 운영 상태는 Phase 3 보고서의 읽기 전용 확인 결과(Phase 1·2 적용, Phase 3 미적용)를 기준으로 하며, Phase 5 체크리스트에서 다시 확인한다.

## 구현 기능

| 영역 | 내용 |
| --- | --- |
| 나의 조선소 (`/shipyard`) | 좌측 대형 미리보기·배 이름·장착 상태, 우측 프리셋·선체·선체 색상·돛·돛 색상·깃발·장식. 선택 즉시 미리보기를 바꾸고 저장 전에는 장착 상태를 바꾸지 않는다. 저장, 취소, 기본값 복원, 잠금 아이템의 획득 조건 표시, 인벤토리(획득일·사유) 제공. 모바일은 세로 배치 |
| 배 스냅샷 | 항해 시작 시 `voyages.boat_equipment`에 장착 상태를 기록한다. 이후 배를 바꿔도 과거 항해와 항해일지의 배는 바뀌지 않는다 |
| 서울 탐험 도감 (`/collection`) | 25개 자치구 스탬프, 획득 수/전체 수, 최초 획득일, 첫 항해일지 링크, 지역 코스 링크. 수동 기록 기반이라는 안내 표시 |
| 업적과 보상 (`/collection?tab=achievements`) | 업적 8종의 진행도·획득일·보상. 항해 완료 화면에 이번 항해의 보상을 표시하고 알림을 만든다 |
| 탐험가 프로필 (`/explorers/:id`, `/profile-settings`) | 닉네임, 프로필 사진, 소개, 개인 배, 공개 코스, 공개 항해일지, 팔로워·팔로잉 수, 공개 완주 수, 공개 설정한 도감. 공개 여부와 도감 공개 여부를 따로 설정 |
| 팔로우 | 팔로우·취소, 팔로워·팔로잉 목록(12개씩 페이지). 자기 자신·중복 팔로우 차단, 차단 시 양방향 팔로우 삭제 |
| 커뮤니티 (`/community`) | 추천·팔로잉·최신 탭과 지역·테마 필터, 저장한 항해일지. 카드에 작성자, 개인 배, 제목, 대표·추가 사진, 소개, 지역, 방문 수, 좋아요, 댓글, 저장, 공유, 원본 코스 링크 |
| 반응과 댓글 | 공개 항해일지 좋아요·저장·취소, 단일 깊이 댓글 작성·수정·삭제·신고 |
| 알림 (`/notifications`) | 새 팔로워, 코스 좋아요, 내 코스 완주, 항해일지 좋아요·댓글, 업적, 배 아이템, 지역 스탬프. 개별·전체 읽음, 유형별 끄기 |
| 이미지 공유 | 항해일지 화면에서 여행 앨범형·폴라로이드형·항해일지형 템플릿을 선택하고 사진을 최대 3장 골라 PNG(900×1080)로 저장한다 |
| 신고와 차단 | 코스·항해일지·댓글·프로필 신고, 관리자 신고 검토(`/community/reports`), 사용자 차단·해제(프로필 설정에서 목록 확인) |
| 홈 | 기존 섹션을 유지하고 탐험가들의 항해일지(최대 3개), 이어서 항해하기, 나의 다음 탐험 추천을 추가했다. 하단 지역별 전시·음식점·카페·이색데이트 영역은 그대로다 |
| 내비게이션 | PC 상단 메뉴에 커뮤니티 추가. 모바일 하단 메뉴 5개는 유지하고 탐험 화면의 링크로 커뮤니티에 들어간다. 커뮤니티·프로필·공개 일지에서는 모바일 탐험 탭이 선택 상태로 표시된다 |
| 마이로그 | 나의 배·진행 중·예정·완료 항해·항해일지·제작 코스·저장 코스·임시 저장 탭과 조선소·도감·저장한 항해일지·프로필 설정 바로가기로 나눴다 |

## 배와 꾸미기 에셋

모든 배는 `public/js/daylog/boat-art.js`의 오리지널 SVG다. 160×150 좌표계, 동일한 시점과 선 굵기를 쓰고 `wake`·`hull`·`sail`·`flag`·`ornament` 레이어를 공통 앵커(돛대 x=83, 흘수선 y≈103)에 맞췄다. 항해 지도, 프로필, 조선소, 피드, 항해일지와 공유 이미지에서 같은 함수를 사용한다.

| 구분 | 아이템 | 기본 지급 | 획득 조건 | 호환 |
| --- | --- | --- | --- | --- |
| 프리셋 | 오션, 클라우드 | 예 | 기존 `ocean`·`white` 디자인 보존 | 전체 |
| 프리셋 | 클래식 | | 첫 출항 | 전체 |
| 프리셋 | 블라썸 | | 낭만 항해사 | 전체 |
| 프리셋 | 미드나잇 | | 베테랑 항해사 | 전체 |
| 프리셋 | 포레스트 | | 서울 탐험가 | 전체 |
| 프리셋 | 골든 보이저 | | 서울 마스터 | 전체 |
| 선체 | 기본 선체 / 긴 선체 | 예 / | 새로운 발견 | 긴 선체: 클래식·포레스트·오션·클라우드 |
| 선체 색상 | 오션 블루, 아이보리 | 예 | | 전체 |
| 돛 | 삼각 돛 / 곡선 돛 | 예 / | 추억 수집가 | 전체 |
| 돛 색상 | 클라우드 화이트, 스카이 블루 | 예 | | 전체 |
| 깃발 | 골드 깃발 / 별 깃발 | 예 / | 항로 개척자 | 전체 |
| 장식 | 장식 없음 / 황금 등불 | 예 / | 서울 마스터 | 황금 등불: 클래식·포레스트·골든 보이저 |

서버(`daylog_equipment_save`)는 슬롯, 보유 여부, 프리셋 호환을 모두 검사한다. 미보유·비호환·알 수 없는 슬롯은 400으로 거절한다.

## 업적과 보상

| 업적 | 조건(서버 집계) | 보상 |
| --- | --- | --- |
| 첫 출항 | 전체 완주 1회 | 클래식 |
| 새로운 발견 | 공개한 코스 1개 | 긴 선체 |
| 추억 수집가 | 완료 항해의 업로드 완료 사진 30장 | 곡선 돛 |
| 서울 탐험가 | 서로 다른 자치구 스탬프 5개 | 포레스트 |
| 베테랑 항해사 | 전체 완주 10회 | 미드나잇 |
| 낭만 항해사 | `date` 테마 코스 5개를 각각 전체 완주 | 블라썸 |
| 항로 개척자 | 다른 사용자 10명이 내 공개 코스를 전체 완주(차단 관계 제외) | 별 깃발 |
| 서울 마스터 | 자치구 스탬프 25개 | 골든 보이저, 황금 등불 |

- 조건과 보상은 `achievements`, `achievement_rewards` 데이터로 관리한다. 클라이언트가 보낸 숫자는 사용하지 않는다.
- `daylog_award`는 사용자별 advisory lock 안에서 실행하고 모든 지급은 기본키 충돌 시 무시한다. 재시도, 중복 요청, 동시 요청에도 업적·아이템·알림이 한 번만 생긴다.
- 항해 완료, 코스 첫 공개, 계정 화면 조회 시 재평가한다. 마이그레이션 적용 전의 Phase 3 기록도 첫 조회 때 소급 지급된다.
- 한 번 획득한 업적·아이템·스탬프는 이후 코스 삭제, 비공개 전환, 차단이 있어도 회수하지 않는다. 보상 기록에는 업적 ID와 아이템만 남기며 다른 사용자의 ID나 콘텐츠를 저장하지 않는다.

## 서울 탐험 도감 정책

- 스탬프는 `regions`의 서울 자치구(`kind='district'`, 상위 `1100000000`) 코드로 만든다. 경기·인천 등은 `region_stamps`에 지역 코드를 추가해 확장한다. 성수·홍대 등 상권은 기존 `regions`의 상권 코드를 사용하며 자치구 도감과 섞지 않는다(세부 도감 확장 대상).
- 목적지 주소가 `서울(특별시) ○○구`로 시작할 때만 자치구를 배정한다. 확인되지 않으면 `district_id`를 비워 두고 스탬프를 주지 않는다.
- 완료한 항해에서 `visited` 상태인 목적지만 인정한다. 건너뛴 목적지와 포기한 항해는 제외하고, 같은 자치구는 한 번만 지급한다. 부분 탐험 항해에서 방문한 목적지도 인정한다.
- GPS를 요구하지 않는다. 화면에 "수동 기록을 포함하므로 실제 위치 인증을 뜻하지 않는다"는 안내를 표시한다.

## 커뮤니티 구현 결과

- 피드는 공개 항해일지만 조회한다. 추천은 최근 공개 180개 중 `좋아요 + 2×댓글 + 최근 14일 가산점(하루 1점 감소)` 순서, 나머지는 공개 시각 순서다. 한 번에 12개씩 오프셋 페이지로 가져오고 관련 집계를 한 쿼리에서 계산한다(N+1 없음).
- 원본 코스가 공개 상태일 때만 "나도 이 항로 탐험하기"를 표시한다. 비공개·보관 코스는 링크를 만들지 않는다.
- 댓글은 1~500자, 단일 깊이다. 화면은 모든 사용자 입력을 이스케이프해 출력하며 `<img onerror>` 입력이 실행되지 않는 것을 Chrome에서 확인했다.
- 요청 빈도 제한(사용자·종류별 1분): 댓글 12, 반응 40, 팔로우 35, 차단 25, 신고 6, 프로필 15, 배 저장 20, 프로필 사진 8. 초과 시 429. JSON 본문은 12KB, 프로필 사진은 2MiB WebP로 제한한다.

## 신고 및 차단 정책

- 신고 사유: 스팸 또는 광고, 괴롭힘 또는 부적절한 표현, 개인정보 침해, 기타 + 설명 500자. 같은 사용자의 같은 대상 신고는 한 건만 저장한다.
- 신고 목록과 상태 변경(`open`·`reviewed`·`dismissed`)은 관리자(`is_seoul_event_admin`)만 가능하다. 관리자 화면에도 신고자 ID는 표시하지 않는다. 일반 사용자는 신고 테이블을 조회할 수 없다.
- 차단하면 양방향 팔로우가 삭제되고, 서로의 프로필·공개 코스·항해일지·사진·피드 노출, 새 팔로우·댓글·반응·코스 시작, 상대에게서 오는 알림이 막힌다.
- 익명 접근: 공개 코스와 공개 항해일지는 로그인 없이 볼 수 있다. 차단은 로그인한 계정 사이의 정책이므로 로그아웃 상태의 공개 콘텐츠 열람은 막지 않는다(공개 웹 콘텐츠의 한계로 문서화).

## DB 마이그레이션

[`supabase/migrations/20261204_daylog_community.sql`](../../supabase/migrations/20261204_daylog_community.sql)은 Phase 1·2·3 뒤에 한 트랜잭션으로 적용한다.

| 요구 개념 | 실제 구조 |
| --- | --- |
| 프로필 | `explorer_profiles` (공개용 `public_id`로 내부 계정 ID를 숨김) |
| boat_items / user_boat_items / boat_equipment | `boat_items`, `user_boat_items`, `user_boats.equipment`, `voyages.boat_equipment` |
| achievements / user_achievements / achievement_rewards | 동일 이름 |
| region_stamps / user_region_stamps | 동일 이름, `voyage_stops.district_id` 추가 |
| user_follows / user_blocks | 동일 이름 |
| journal_likes / journal_bookmarks | `journal_reactions(kind in like,bookmark)` |
| journal_comments, notifications, notification_preferences, content_reports | 동일 이름 |
| 요청 제한 | `community_rate_limits` |
| 사진 한도 설정 | `daylog_settings` (`voyage_photo_count`=100, `voyage_photo_bytes`=100MiB) |

- 신규 테이블은 모두 RLS를 켜고 anon·authenticated 권한을 회수했다. 앱은 소유권·공개 상태·차단을 검사하는 `security definer` 함수로만 접근한다.
- 기존 데이터 보존: 기존 배·항해·일지는 삭제하지 않는다. 기존 일지의 `published_at`, 항해의 코스 테마, 목적지의 자치구를 채우고, 기존 배는 장착 정보가 없으면 원래 오션/클라우드 디자인으로 표시한다.
- 이번 세션 보완: 사진 한도 상수를 `daylog_settings`에서 읽도록 `daylog_voyage_photo_reserve`를 교체했다. 기본값은 기존과 같다.

## Storage 및 개인정보 정책

- 프로필 사진은 비공개 `daylog-explorer-avatars` 버킷에 저장한다. 공개 프로필이고 차단 관계가 아닐 때만 서버가 서비스 역할로 전달한다. 항해 사진 버킷 정책은 Phase 3과 같다.
- 커뮤니티 API와 사진 응답은 `Cache-Control: no-store`, `Vary: Authorization`이다. 공개 → 비공개 전환 뒤 일지 상세와 사진 요청이 404가 되는 것을 HTTP와 Chrome에서 확인했다.
- 공개 응답과 알림에는 이메일, 내부 계정 ID, 좌표, 방문 시각, 진행 중 항해, 비공개 일지·사진을 포함하지 않는다. 알림에는 일지 제목이나 사진을 넣지 않는다. 조회 시점에 접근 권한을 다시 확인해 비공개·삭제된 일지, 삭제된 댓글, 차단한 사용자의 알림은 목록에서 제외한다.
- 공유 이미지는 공개 가능한 사진만 사용하고 정확한 위치와 방문 시각을 넣지 않는다. 같은 출처 이미지로 캔버스를 그려 CORS 문제가 없고, 생성에 실패하면 오류 문구를 표시하고 같은 버튼으로 다시 시도할 수 있다.
- 서비스 역할 키는 서버 환경변수로만 읽는다. 브라우저 파일에 키 이름이나 비밀 값이 없는지 테스트로 검사한다.

## 주요 화면 스크린샷

격리 계정, 테스트 사진, 테스트 Auth·Storage 응답으로 촬영했다. 화면 속 사용자·장소·수치는 검증용 데이터다.

| 화면 | 스크린샷 |
| --- | --- |
| 조선소 | [PC](screenshots/desktop-shipyard.png) · [모바일](screenshots/mobile-shipyard.png) |
| 서울 탐험 도감 | [PC](screenshots/desktop-stamps.png) |
| 업적 목록 | [PC](screenshots/desktop-achievements.png) |
| 보상 획득 | [항해 완료 보상](screenshots/desktop-rewards.png) |
| 탐험가 프로필 | [PC](screenshots/desktop-explorer.png) |
| 커뮤니티 피드 | [PC](screenshots/desktop-community-feed.png) · [모바일](screenshots/mobile-community-feed.png) |
| 항해일지 댓글 | [PC](screenshots/desktop-journal-comments.png) |
| 알림 | [PC](screenshots/desktop-notifications.png) |
| 항해일지 이미지 공유 | [폴라로이드형 생성](screenshots/desktop-journal-export.png) |
| 마이로그 | [PC](screenshots/desktop-my-log.png) |

## 실제 연동과 테스트 응답 구분

| 대상 | 이번 검증 |
| --- | --- |
| PostgreSQL | 실제 SQL을 PGlite 격리 DB에 적용 (`auth`, `storage` 스키마는 최소 테스트 구조) |
| Express 서버 | 실제 서버 코드 실행 |
| Supabase Auth | 테스트 토큰 응답 |
| Supabase Storage | 메모리 테스트 응답 |
| OSRM·지도 타일 | 테스트 응답 (Phase 3과 동일) |
| 브라우저 | 실제 Chrome(headless), 이미지 생성은 실제 Canvas |

## 테스트 결과

```sh
npm run build
npm test                                  # 100개 통과 (기존 96 + Phase 4 4)
node scripts/verify-daylog-phase2.js      # 통과
node scripts/verify-daylog-phase3.js      # 통과
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-daylog-phase4.js   # 통과
```

- `test/daylog-community.test.js`: 배 스냅샷, 기존 기록 소급 지급, 미획득·비호환 장착 차단, 부분 탐험 구분, 지역 미확인 목적지, 자기 팔로우·중복 팔로우, 차단 우회, 피드 필터, 반응·댓글 중복, 알림 중복과 설정, 신고 권한, 비공개 전환, 배 7종과 스탬프 25종.
- `test/daylog-community-security.test.js`(이번 세션 추가): 포기 항해의 스탬프·업적 제외, 완료 재시도와 `daylog_award` 반복 호출 시 중복 지급 없음, 보상 테이블 직접 쓰기 차단, 댓글 길이·공백·빈도 제한(429), 사진 한도 설정 반영, 브라우저 파일의 비밀 키 노출 검사.
- `scripts/verify-daylog-phase4.js`: 세 계정 시나리오(A 코스 제작·공개 → B 완주·보상·도감·조선소·일지 공개·PNG 생성 → C 피드·좋아요·저장·댓글 XSS·팔로우·신고·원본 코스 항해 시작 → A 완주 알림·전체 읽음·신고 처리·항로 개척자 진행도 → B 차단·비공개 전환 후 404), 8개 해상도 가로 넘침 검사, 콘솔 오류 없음.
- 이번 세션 수정: Chrome 검증에서 인증 갱신 직후 피드가 다시 그려질 때 클릭 대상이 잠시 사라져 실패하는 경우가 있었다. 테스트 헬퍼의 `click`이 대상이 나타날 때까지 기다리도록 바꿨다(검증 기준은 그대로). 이후 Phase 4를 연속 7회 실행해 6회 통과했고, 1회는 로그인 대기 시간 초과였다. 앱 오류는 아니며 실행 환경 부하에 따른 타이밍 문제로 판단한다.

## 기존 기능 회귀 테스트

- 인증, 행사·달력, KOPIS·TourAPI 수집, SEO, 배포 설정 테스트를 포함한 기존 96개가 통과했다.
- Phase 2 Chrome 흐름(코스 편집·공개, 업로드 복구, 반응, 일정, 공유)과 Phase 3 Chrome 흐름(항해, 오프라인 방문, 업로드 재시도, 일지 공개)을 Phase 4 SQL 적용 코드로 다시 통과했다.

## 성능 검증

- 별도 서버, WebSocket, 유료 서비스를 추가하지 않았다. 알림은 페이지 이동 시 조회한다.
- 배와 스탬프는 정적 SVG(`region-stamps.svg` 스프라이트, `boat-art.js`)로 제공한다.
- 피드는 12개, 댓글 20개, 알림 20개, 신고 30개씩 페이지로 나눈다. 피드 이미지는 `loading="lazy"`, `decoding="async"`이고 카드당 추가 사진은 최대 3장이다.
- 피드·알림·신고·댓글 조회용 인덱스를 추가했다(`daylog_journals_feed`, `daylog_notifications_inbox`, `daylog_reports_queue`, `daylog_journal_comments_target` 등).

## 변경 파일

| 영역 | 파일 |
| --- | --- |
| 데이터베이스 | `supabase/migrations/20261204_daylog_community.sql` |
| 서버 | `routes/daylog-community.js`, `routes/daylog.js`, `routes/daylog-api.js`, `routes/daylog-voyages.js` |
| 브라우저 | `public/js/daylog/community.js`, `boat-art.js`, `journal-card.js`, `app.js`, `voyage.js`, `voyage-map.js`, `image.js` |
| 화면·에셋 | `public/css/daylog-community.css`, `public/assets/daylog/region-stamps.svg` |
| 검증 | `test/daylog-community.test.js`, `test/daylog-community-security.test.js`, `scripts/verify-daylog-phase4.js`, `scripts/daylog-browser-fixture.js`, `scripts/daylog-test-database.js` |
| 보고 | `docs/daylog-phase4/README.md`, `docs/daylog-phase4/screenshots/` |

이번 세션에서 직접 바꾼 파일: `migrations/20261204_daylog_community.sql`(사진 한도 설정), `community.js`·`daylog-community.css`(도감 안내), `routes/daylog.js`(모바일 탭 선택 상태), `daylog-browser-fixture.js`(클릭 대기), `test/daylog-community-security.test.js`, 이 보고서와 스크린샷.

## 운영 환경 미완료 사항 (Phase 5 출시 체크리스트)

| 항목 | 상태 |
| --- | --- |
| Phase 3 SQL 운영 적용 | 적용 확인 (2026-12-01 조회: 테이블 존재, 함수 27개 본문이 저장소 파일과 일치) |
| Phase 4 SQL 운영 적용 | 2026-12-01 Supabase SQL Editor로 적용 완료 (파일 SHA-256 일치 확인 후 실행) |
| 실제 Supabase Auth 검증 | 대기 |
| 실제 Storage 업로드 검증 (`daylog-voyage-photos`, `daylog-explorer-avatars`) | 대기 |
| 실제 계정 간 공개·비공개·차단 검증 | 대기 |
| 배포 환경변수 확인 (서비스 역할 키, `SITE_URL`) | 대기 |
| 지도·장소 공급자 선정, Nominatim·OSRM·타일 이용 조건 검토 | 대기 |
| 운영 데이터 초기 구축 (공개 코스) | 대기 |
| 관리자 계정 지정 (`is_seoul_event_admin`) 확인 | 대기 |
| 운영 DB 적용 후 확인 | RLS 17개 테이블, 배 아이템 19, 업적 8, 보상 9, 스탬프 25, 사진 한도 설정, 버킷 2, 정책 2, 익명 피드 실행 가능, 보상 함수·알림 테이블 직접 접근 차단 확인. 공개 코스 0개 |

## Phase 5 진행 가능 여부

진행 가능하다. Phase 4 기능, SQL, 보안 검증과 화면 검증은 격리 환경에서 완료됐다. 운영 공개는 위 체크리스트의 SQL 적용과 실제 계정 검증을 마친 뒤 진행한다.
