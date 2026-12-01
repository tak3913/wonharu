# DAYLOG Phase 5 — 운영 환경 구축 및 서울 웹서비스 출시 준비

작성일 2026-12-01. **최종 판정: 공개 출시 불가(출시 준비 단계).** 이유와 남은 작업은 [출시 체크리스트](launch-checklist.md)에 항목별로 정리했다.

## 1. 전체 프로젝트 사전 검증

요청서의 현재 상태와 실제 상태가 다르다. 운영 상태는 Chrome에 로그인된 Supabase SQL Editor에서 읽기 전용 쿼리로 확인했다.

| 항목 | 요청서 | 실제 (2026-12-01 확인) |
| --- | --- | --- |
| Phase 1·2 SQL | 운영 적용 | 적용 |
| Phase 3 SQL | 운영 미적용 | **적용되어 있음.** 함수 본문이 저장소 파일과 일치 |
| Phase 4 SQL | 운영 미적용 | **적용됨.** Phase 4 작업 중 사용자 요청으로 SQL Editor에서 실행 |
| 운영 스키마 비교 | — | 격리 DB에 1~4를 처음부터 적용한 결과와 운영 DB 비교: DAYLOG 함수 66개 본문, 테이블 34개(RLS 모두 켜짐), 정책 16개, 컬럼 구성 모두 일치 |
| 배포 | — | `duck-calender.vercel.app`에서 Phase 4 코드가 동작 중(`/api/daylog/community/feed` 200). Phase 5 코드는 미배포 |
| 운영 데이터 | — | Auth 사용자 1명, DAYLOG 코스 0개, DAYLOG 파일 0개, 행사 43건(게시 23건), DB 크기 약 14 MB, PostgreSQL 17.11 |
| Supabase 요금제 | — | 대시보드 표시 기준 **Free** (자동 백업 없음, 7일 미사용 시 일시 정지) |
| 테스트 | 100개 | 이 작업 후 102개 (Phase 5 운영 테스트 1개, 보안 보강 테스트 포함) |

## 2. Phase 5 구현 결과

| 영역 | 구현 |
| --- | --- |
| 운영 DB | [`20261205_daylog_operations.sql`](../../supabase/migrations/20261205_daylog_operations.sql), 롤백 [`20261205_daylog_operations_rollback.sql`](../../supabase/rollback/20261205_daylog_operations_rollback.sql) |
| 공식 추천 항로 | `courses`에 공식 추천, 메인 노출, 우선순위, 노출 시작·종료일, 정보 확인일, 확인 출처. 공식 추천은 확인일과 출처가 없으면 저장되지 않고, 메인 노출은 공식 추천만 가능 |
| 메인 화면 | “오늘의 가장 핫한 데이트”에 운영자 추천이 있으면 **운영자 추천** 배지와 “인기 순위가 아닙니다” 문구를 표시하고, 없으면 실제 반응(좋아요·저장·완주) 기준이라고 표시. 공지 배너, 첫 방문 안내, 가입 후 기본 배 설정 안내 |
| 지역별 추천 장소 | `daylog_spots`(전시회·공연, 음식점, 카페, 이색데이트, 소품샵, 산책 명소). 출처·확인일·종료일·이미지 권리 관리. 종료된 행사, 폐업, 초안, 숨김은 노출 안 함. 상단 코스 검색 지역과 독립된 지역 선택. 장소 카드에서 저장, **코스에 추가**(편집기로 전달), 카카오맵 열기. 전시회·공연 분류에는 기존 KOPIS·행사 데이터를 함께 표시 |
| 관리자 페이지 `/operations` | 대시보드(사용자·코스·항해·신고·사진·Storage·행사 수집 실행·최근 작업), 코스·공식 추천 설정과 공개 중단, 추천 장소, 사용자(마스킹된 이메일, 테스트 계정 지정, 7일 이용 제한·해제), 공개 항해일지 비공개 처리, 댓글 삭제, 공지사항, 사진 한도 설정, 미사용 파일 미리보기와 정리, 감사 기록, 기존 신고 처리 화면 연결 |
| 관리자 권한 | 기존 `event_admins`/`is_seoul_event_admin()` 재사용. 모든 관리자 DB 함수가 직접 권한을 확인하고(일반 사용자 42501 → HTTP 404), 변경은 `daylog_admin_actions`에 기록 |
| 테스트 계정 | 관리자가 지정한 계정의 코스·항해일지는 탐험 목록, 메인, 커뮤니티 피드, 사이트맵에서 제외되고 좋아요·저장·완주 수에도 합산되지 않음(직접 URL은 열림) |
| 이용 제한 | 제한 기간 동안 공개 코스 저장, 좋아요·저장, 댓글·반응·팔로우·신고, 일지 공개가 `PT403`(HTTP 403)으로 거부 |
| 지도·장소 | 장소 검색은 저장이 허용된 DAYLOG 추천 장소에서 검색. “주소로 좌표 확인”은 국토교통부 브이월드 지오코더(서버 키). 외부 길찾기·지도 열기는 카카오맵 URL(키 불필요). 실제 도보 경로가 없으면 “좌표 기반 직선 연결 · 실제 도보 경로 미확인” 표시 유지. 감성 항해 지도는 그대로 |
| 정책 페이지 | `/terms`, `/privacy`, `/community-policy`, `/location`, `/report-guide`, `/contact`. 실제 저장 구조 기준 **검토용 초안**(페이지 상단에 명시). 하단 메뉴 연결 |
| 계정 삭제 | 프로필 설정에서 “계정 삭제” 입력 후 삭제. DB 정리(한 트랜잭션) → Storage 파일 삭제 → Auth 사용자 삭제 순서이며, 각 단계는 다시 실행해도 안전 |
| SEO | 사이트맵에 공개 코스, 공개 항해일지, 커뮤니티, 정책 페이지 추가(테스트 계정 제외). robots.txt에 마이로그·코스 제작·항해·알림·프로필 설정·운영 관리 제외. 정책 페이지 index |
| 배포 준비 | GitHub Actions CI(빌드, 테스트, Phase 2~5 Chrome 흐름. 파일은 `docs/daylog-phase5/github-workflow/ci.yml`에 있으며 `.github/workflows/`로 옮겨야 활성화), Vercel 빌드 명령 `npm run build && npm run test:ci`(테스트는 모든 서비스 키를 제거한 환경에서 실행), 운영에서 `DAYLOG_DEMO=1`이면 경고 기록 |
| 성능 | 코스 편집기 모듈을 `/create-course`에서만 불러오도록 분리 |

## 3. 운영 DB 적용 상태와 Phase 5 적용 계획

- 20261201~20261204: 운영 적용 확인(위 비교 결과).
- **20261205_daylog_operations.sql: 미적용 — 사용자 승인 필요.**

사전 점검 결과(읽기 전용): 새 테이블·컬럼 이름 충돌 없음, `event_admins` 1명, `ingestion_runs`·`event_admin_actions` 존재, DAYLOG 파일 0개, 공개 코스 0개라 기존 데이터 영향 없음.

| 점검 항목 | 결과 |
| --- | --- |
| 테이블·데이터 충돌 | 새 테이블 5개, `courses` 컬럼 6개, `voyage_photos.created_at` 추가. 기존 행은 기본값으로 채워짐 |
| 외래키·고유 제약 | `daylog_spots(source, source_ref)` 고유, 저장 목록은 `(user_id, spot_id)` 기본키, 노출 기간 검사 제약 |
| RLS | 새 테이블 모두 RLS 켜고 anon·authenticated 권한 회수 |
| 함수 권한 | 공개: 추천 장소·공지 조회. 로그인: 장소 저장·검색, 관리자 함수(내부에서 관리자 확인). 서비스 역할만: 계정 삭제 준비 |
| Storage | 새 버킷 없음. 정리 기능은 기존 3개 버킷 대상 |
| 교체 함수 | `daylog_community_rate`(이용 제한), `daylog_public_courses`·`daylog_community_feed`(테스트 계정 제외), `daylog_admin_report_status`(감사 기록) |
| 실패 시 | 파일 전체가 한 트랜잭션이라 오류가 나면 아무것도 바뀌지 않음 |
| 롤백 | 롤백 SQL을 격리 DB에서 적용해 Phase 4 상태와 함수·컬럼·트리거·제약 573개가 완전히 같아지는 것을 확인. 단, Phase 5 테이블의 데이터는 사라짐 |
| 백업 | Free 요금제는 자동 백업이 없다. 적용 전 `supabase db dump --linked -f backup.sql`(Supabase CLI) 또는 대시보드 내보내기로 백업을 받는다 |

실행 순서: 백업 → 20261205 실행 → 아래 확인 쿼리 → Phase 5 코드 배포.

```sql
select to_regclass('public.daylog_spots') is not null as spots,
  (select count(*) from information_schema.columns where table_name='courses' and column_name in ('official','feature_priority')) = 2 as columns,
  has_function_privilege('anon','public.daylog_admin_overview()','execute') = false as admin_closed;
```

배포 전에 SQL을 먼저 적용해야 한다. SQL 없이 Phase 5 코드를 배포하면 추천 장소·공지·관리자 화면만 오류 상태가 되고 기존 기능은 동작한다(장소 검색은 빈 결과로 대체).

## 4. 실제 Supabase 검증 결과

**미실행 — 완료로 보고하지 않는다.** 승인된 테스트 계정 3개가 없고, 계정 생성은 사용자 승인 사항이다.

준비한 것:

- [`scripts/verify-daylog-live.js`](../../scripts/verify-daylog-live.js): 배포 사이트와 실제 Supabase(Auth·DB·Storage)로 이메일 로그인, 코스 사진 업로드·공개, 익명 조회, 좋아요·저장·일정, 항해 시작·방문·사진·완료·일지 공개, 댓글·신고, 완주 알림, 업적, 차단, 일지·코스 비공개 후 404, 선택 시 계정 삭제까지 15단계를 검사한다.
- 같은 스크립트를 격리 환경(테스트 Auth·Storage 응답)에 연결한 시험 실행에서 15/15 통과해 스크립트 자체의 흐름은 확인했다. 이 결과는 실제 운영 검증이 아니다.
- OAuth(Google·Naver)는 브라우저 동의 화면이 필요해 스크립트 대상이 아니며, 운영 도메인에서 수동 확인이 필요하다.

실행 방법: 관리자 화면에서 세 계정을 테스트 계정으로 지정한 뒤 `DAYLOG_LIVE_ORIGIN`, `DAYLOG_LIVE_ACCOUNTS`를 설정하고 `npm run verify:live`.

## 5. 지도 공급자 비교와 선정

공식 문서 기준(2026-12-01 조회). 요금과 쿼터는 공급자가 바꿀 수 있다.

| 항목 | 카카오맵 | 네이버 지도(NCP Maps + 검색 API) | Google Maps Platform | OpenStreetMap 계열 |
| --- | --- | --- | --- | --- |
| 국내 장소·음식점·카페 검색 | 우수(키워드·카테고리 검색) | 지역 검색 API는 결과 최대 5개, 하루 25,000회 | 국내 장소 정보 상대적으로 약함 | 국내 상점 데이터 부족 |
| 주소·좌표 | 주소↔좌표 변환 제공 | Geocoding 제공 | Geocoding 제공 | Nominatim(전용 서버 필요) |
| 지도 표시 | JavaScript SDK | Web Dynamic Map | Dynamic Maps | 타일 서버 필요 |
| 도보 경로 | 공개 REST API 없음(길찾기는 URL 연결만, 카카오모빌리티 도보 API는 제휴용) | Directions는 자동차 경로 | 한국은 Routes 도보 경로 미지원 | 자체 OSRM foot 프로필 가능 |
| 무료 사용량 | 로컬 API 일 100,000건(키워드·카테고리), 계정당 첫 앱만 무료 | Dynamic Map 등 대표 계정 무료 이용량 | Essentials SKU 월 10,000건, Pro SKU 월 5,000건 | 공개 서버는 상업 대량 사용 불가 |
| 초과 비용 | 키워드·카테고리 검색 건당 2원, 주소 변환 0.5원 | 종량 요금 | Text Search Pro 1,000건당 $32 등 | 서버 운영비 |
| **데이터 저장** | **로컬 API 결과(좌표 포함) 저장 금지, 실시간 호출만 허용** | 약관 검토 필요 | 장소 ID 외 캐싱 제한 | ODbL, 출처 표시 시 저장 가능 |
| 출처 표시 | 로컬 결과는 별도 표기 불요 | 필요 | 필요 | © OpenStreetMap 표기 |
| 상업적 이용 | 가능(API 재판매·별도 과금 금지) | 가능 | 가능 | 공급자별 |
| 전국·해외 확장 | 국내 전국 | 국내 전국 | 해외에 강함 | 전 세계 |

**선정과 근거**

- **지도 표시·외부 길찾기: 카카오맵.** 국내 사용자에게 익숙하고, 외부 링크는 키 없이 동작한다. 지도 SDK는 JavaScript 키를 운영 도메인으로 제한해 사용한다.
- **저장되는 장소 데이터: 공공데이터와 직접 확인 정보.** DAYLOG 코스는 장소 이름·주소·좌표를 저장해야 하는데, 카카오 로컬 API 결과는 정책상 저장할 수 없다(카카오 데브톡 공식 답변 기준). 그래서 장소 원천을 관리자 입력(공식 홈페이지 등)과 공공데이터(TourAPI, 공공누리 1유형 이미지)로 두고, 좌표는 저장이 허용된 브이월드 지오코더로 확인한다.
- **도보 경로: 미제공.** 국내에서 공개 도보 경로 API를 쓸 수 있는 공급자가 없어 직선 연결임을 표시하고 카카오맵 길찾기로 연결한다. 자체 OSRM 서버는 비용이 들어 도입하지 않았다(기존 어댑터는 유지).
- 해외 확장 시 Google Maps를 표시 공급자로 추가할 수 있도록 표시·검색·경로를 분리해 두었다.

## 6. API 연결 상태

| API | 상태 |
| --- | --- |
| Supabase Auth·DB·Storage | 운영 연결(Phase 4 배포본 기준). Phase 5 기능은 SQL 적용 후 동작 |
| 카카오맵 외부 링크 | 구현 완료(키 불필요) |
| 카카오맵 JavaScript 키 `DAYLOG_KAKAO_JS_KEY` | **미발급.** 설정 시 `/api/daylog/options`로 전달되도록 준비. 지도 SDK 화면 연동은 키 발급 후 진행 |
| 브이월드 지오코더 `DAYLOG_VWORLD_KEY` | **미발급.** 미설정 시 편집기에서 “주소 확인 서비스가 아직 설정되지 않았어요” 안내, 수동 등록은 계속 가능 |
| OSRM | 미설정(직선 표시) |
| KOPIS·서울시·TourAPI 행사 수집 | 기존 CLI 유지. 운영 행사 43건 중 23건 게시 |
| TourAPI 장소(음식점·카페 등) 수집 | **미구현.** 키는 로컬 `.env`에 있음. 현재는 관리자 화면 수동 등록 |

## 7. 초기 공식 추천 코스 확보 현황

**0 / 60.** 실제 확인 가능한 장소와 출처 없이 코스를 만들지 않았다. 지역·테마별 60개 목표 슬롯과 필수 확인 항목(장소별 도로명주소·출처 URL, 운영 시간·비용·예약 출처, 이미지 권리, 확인일)을 [`content-tracker.csv`](content-tracker.csv)로 준비했다. 작성 절차: 관리자 계정으로 코스 작성 → 공개 → `/operations` 코스 탭에서 공식 추천, 확인일, 출처 입력 → 필요하면 메인 노출 기간 설정.

## 8. 지역별 추천 데이터 현황

추천 장소 0건(운영 SQL 미적용). 화면은 장소가 없을 때 해당 지역 코스의 장소와 공개 행사를 보여준다. 전시회·공연 분류는 기존 행사 데이터(게시 23건)를 사용한다. 이미지는 공공누리 1유형, 직접 촬영, 사용 허락만 등록할 수 있고 출처 표기가 필수다.

## 9. 관리자 기능

2절 표 참고. 관리자 지정은 SQL Editor에서만 가능하다(클라이언트 권한 없음).

```sql
-- 관리자로 지정할 사용자의 UUID를 Authentication > Users에서 확인한 뒤 실행
insert into public.event_admins(user_id) values ('<user uuid>') on conflict do nothing;
```

운영 DB에는 이미 관리자 1명이 등록되어 있다(어떤 계정인지는 사용자 확인 필요).

## 10. 개인정보 및 보안 검증

| 항목 | 격리 환경 검증 | 운영 검증 |
| --- | --- | --- |
| 다른 사용자 데이터·비공개 코스·일지·사진 | Phase 2~4 테스트, Chrome 흐름 | 미실행(라이브 스크립트 준비) |
| 관리자 권한 우회 | 일반 계정의 관리자 함수 42501, API 404, 관리자 테이블 직접 조회 거부 | 미실행 |
| 차단 우회, 댓글 XSS, 중복 보상 | Phase 4 테스트 + Chrome | 미실행 |
| SQL Injection | 모든 DB 접근이 매개변수 RPC, 동적 SQL은 상수 문자열만 사용 | — |
| 파일 업로드 검증 | WebP 서명·크기 검사(기존) | 미실행 |
| 서비스 역할 키 노출 | 브라우저 파일 검사 테스트, `/api/auth/config`는 anon 키만 반환(운영 응답 확인) | 운영 응답 확인 |
| 요청 빈도 제한 | 댓글 12/분 등, 장소 저장 40/분 | — |
| 방문·완주 통계 위조 | 서버 집계, 테스트 계정 반응 미합산 | — |
| 계정 삭제 | DB 테스트 + Chrome에서 삭제 후 토큰 401 | 미실행 |
| 공개 콘텐츠 캐시 | DAYLOG API는 `no-store`, 정책 페이지만 `s-maxage=3600` | 미실행 |
| 위치 정보 | 좌표 미저장(확인 결과만 저장) 확인 | — |

법적 검토 필요 사항: 브라우저 위치를 한 번이라도 수집하는 기능은 위치정보법상 **위치기반서비스사업 신고** 대상인지 확인이 필요하다. 개인정보 처리방침의 처리 위탁·국외 이전(Supabase 리전, Vercel) 항목은 실제 리전과 계약 내용을 확인해 채워야 한다.

## 11. 저장 공간 및 비용 추정

가정: 월간 활성 사용자 N명, 1인당 월 1.5회 항해 × 사진 8장 × 0.4 MB(1600px WebP), 1인당 월 사진 조회 150장, 12개월 누적. 사진은 현재 서버(Vercel 함수)를 거쳐 전달되므로 Supabase 전송량과 Vercel 전송량이 함께 발생한다. 기존 사진 한도(100장·100 MiB)는 바꾸지 않았다.

| 월간 활성 사용자 | 100 | 500 | 1,000 | 5,000 |
| --- | --- | --- | --- | --- |
| 12개월 누적 사진 | 5.6 GB | 28 GB | 56 GB | 281 GB |
| 월 이미지 전송 | 6 GB | 30 GB | 60 GB | 300 GB |
| DB 크기(추정) | < 0.1 GB | 0.2 GB | 0.3 GB | 1.5 GB |
| Supabase Free 가능 여부 | 불가(Storage 1 GB·전송 5 GB 초과) | 불가 | 불가 | 불가 |
| Supabase Pro | $25 | $25 | $25 | 약 $33 (Storage 초과 181 GB × $0.021 + 전송 초과 50 GB × $0.09) |
| Vercel | 상업 서비스는 Pro 필요($20/월 + 사용량) | 동일 | 동일 | 이미지 프록시 전송량이 포함 크레딧을 넘을 수 있음 |
| 카카오맵·브이월드 | 무료 범위 | 무료 범위 | 무료 범위 | 무료 범위(일간 쿼터 콘솔 확인) |

- Supabase Free 한도를 넘으면 알림과 유예 기간 뒤 Fair Use Policy에 따라 서비스가 제한된다. Free 프로젝트는 7일 미사용 시 일시 정지되고 자동 백업이 없어 운영 서비스에 맞지 않는다.
- Vercel Hobby는 비상업 개인 용도로 제한된다.
- 실측 평균 이미지 크기: 운영 사진 0장이라 측정 불가. 격리 검증 이미지 기준 WebP 재인코딩 결과 수십~수백 KB.
- 비용 절감 후보(미적용, 승인 필요): 공개 사진을 서명 URL 또는 공개 CDN 경로로 직접 전달해 Vercel 전송 제거, 카드용 480px 썸네일 추가 생성.

## 12. 성능 검증

격리 환경, Chrome 390px, 캐시 없음, 로컬 서버(압축 미적용)에서 측정했다. 시간 값은 운영과 다르며 요청 수와 용량을 비교용으로 본다. 원자료: [`performance.json`](performance.json).

| 화면 | 요청 수 | 전체 KB | 스크립트 KB | 이미지 KB | API 요청 |
| --- | --- | --- | --- | --- | --- |
| 메인 | 37 | 596 | 383 | 127 | 10 |
| 탐험 | 28 | 585 | 383 | 125 | 4 |
| 코스 상세 | 33 | 588 | 383 | 128 | 5 |
| 커뮤니티 | 29 | 585 | 383 | 127 | 5 |
| 항해일지 | 30 | 585 | 383 | 126 | 6 |
| 코스 제작 | 28 | 491 | 414 | 3 | 3 |
| 항해(완료) | 30 | 471 | 383 | 5 | 5 |
| 마이로그 | 31 | 467 | 383 | 3 | 7 |
| 조선소 | 27 | 466 | 383 | 2 | 4 |
| 탐험 도감 | 28 | 478 | 383 | 2 | 4 |

- 편집기 분리로 편집기 외 화면의 스크립트가 414 KB → 383 KB(압축 전)로 줄었다. gzip 기준 DAYLOG 모듈 약 45 KB + 인증 번들 약 61 KB.
- 목록은 모두 페이지 단위(코스 100개씩, 피드 12개, 댓글 20개, 관리자 30~50개), 관리자 통계는 한 번의 RPC로 집계해 N+1 요청이 없다.
- 이미지는 `loading="lazy"`, 비공개 이미지와 API는 `no-store`. 공개 → 비공개 전환 후 404는 Phase 3·4 Chrome 흐름과 라이브 스크립트 시험 실행에서 확인했다.
- 남은 개선: 카드용 썸네일이 없어 목록 카드도 원본(최대 1600px)을 받는다.

## 13. 스크린샷

격리 계정과 테스트 데이터로 촬영했다(Chrome 자동화). 실제 기기 검증은 하지 않았다.

| 화면 | 파일 |
| --- | --- |
| 첫 방문 안내 | [PC](screenshots/desktop-home-onboarding.png) |
| 운영자 추천·공지 | [PC](screenshots/desktop-home-featured.png) · [모바일](screenshots/mobile-home.png) |
| 지역별 추천 장소 | [PC](screenshots/desktop-home-spots.png) · [모바일](screenshots/mobile-home-spots.png) |
| 공식 추천 코스 상세 | [PC](screenshots/desktop-official-course.png) |
| 운영 관리 | [대시보드](screenshots/desktop-operations-overview.png) · [공식 추천](screenshots/desktop-operations-courses.png) · [추천 장소](screenshots/desktop-operations-spots.png) · [감사 기록](screenshots/desktop-operations-audit.png) |
| 개인정보 처리방침 | [PC](screenshots/desktop-privacy.png) |
| 계정 삭제 | [PC](screenshots/desktop-account-delete.png) |

## 14. 전체 테스트 결과

```sh
npm run build
npm test                                   # 102개 통과
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-daylog-phase2.js   # 통과
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-daylog-phase3.js   # 통과
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-daylog-phase4.js   # 통과
CHROME_PATH=/usr/bin/google-chrome node scripts/verify-daylog-phase5.js   # 통과
```

- `test/daylog-operations.test.js`: 관리자 권한, 공식 추천 저장 조건, 메인 노출 기간, 테스트 계정 제외와 반응 미합산, 이용 제한(PT403), 추천 장소 노출 조건과 저장, 공지 기간, 설정 범위, 감사 기록, 일지 비공개 처리·댓글 삭제, Storage 미사용 파일 미리보기, 계정 삭제(코스 정리·삭제, 다른 사용자의 항해 보존).
- `scripts/verify-daylog-phase5.js`: 익명 첫 방문 안내와 정책 페이지 6개, 관리자 공식 코스 작성과 추천 설정(출처 누락 거부 포함), 추천 장소·공지 등록, 감사 기록, 메인 운영자 추천 표시, 카카오맵 링크, 장소 → 편집기 추가, 일반 계정의 관리자 화면 거부, 이용 제한 403, 계정 삭제 후 토큰 401, 8개 해상도 가로 넘침 없음, 콘솔 오류 없음.
- 공통 Chrome 도우미가 인증 번들 초기화를 기다린 뒤 로그인하도록 보완했다(간헐적 로그인 시간 초과 해소, 검증 기준 변경 없음).
- 기존 회귀: 인증, 행사·달력, KOPIS·TourAPI 수집, SEO, 배포 테스트 포함 전부 통과.

## 15. 배포 상태

운영 배포 없음(승인 필요). 현재 운영은 Phase 4 코드다. 배포 전 필요한 것: Phase 5 SQL 적용, 환경변수 추가, Vercel 요금제 확인.

## 16. 필요한 사용자 설정

| 설정 | 위치 | 비고 |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL` | Vercel 환경변수 | 기존. 서비스 역할 키는 서버 전용 |
| `DAYLOG_KAKAO_JS_KEY` | 카카오 디벨로퍼스 앱 → 카카오맵 사용 설정 ON → JavaScript 키, Web 플랫폼 도메인에 운영 주소 등록 | 무료 쿼터는 계정의 첫 활성화 앱에만 제공 |
| `DAYLOG_VWORLD_KEY`, `DAYLOG_VWORLD_DOMAIN` | 브이월드 개발자센터 인증키 발급(서비스 도메인 등록) | 서버 전용 |
| `DAYLOG_CONTACT_EMAIL` | Vercel 환경변수 | 정책 페이지 문의처 |
| Supabase Auth Redirect URLs | Authentication → URL Configuration | 운영 도메인과 `/auth-callback.html` |
| Google·Naver OAuth 리디렉션 | 각 콘솔 | 운영 도메인 기준 |
| 관리자 계정 | SQL Editor(9절) | 이미 1명 등록, 확인 필요 |
| 테스트 계정 3개 | 가입 후 `/operations` 사용자 탭에서 테스트 계정 지정 | 라이브 검증용 |
| GitHub 브랜치 보호 | 저장소 Settings → Branches | CI 통과 필수 지정 |
| `DAYLOG_DEMO` | 운영 환경에 넣지 않음 | |

## 17. 남은 문제

1. 공식 추천 코스 0/60, 추천 장소 0건 — 출시의 가장 큰 공백.
2. 실제 Supabase 계정 간 검증과 OAuth 수동 검증 미실행.
3. Phase 5 SQL 운영 미적용, Phase 5 코드 미배포.
4. 카카오맵 SDK 지도 화면(키 필요), 브이월드 키 미발급, TourAPI 장소 수집 CLI 미구현.
5. 약관·처리방침 법률 검토, 위치기반서비스 신고 필요 여부 확인.
6. Supabase Free·Vercel Hobby는 상업 운영에 부적합. 요금제 결정 필요.
7. 카드용 썸네일 없음, 사진이 Vercel 함수를 거쳐 전달됨(비용 변수).
8. 실제 기기(iOS Safari, Android Chrome) 카메라·지도 터치 검증 미실행.

## 18. 최종 출시 가능 여부

**출시 불가.** 출시 판정 기준 15개 중 충족 3개(Phase 1~4 운영 SQL, 전체 회귀 테스트, 비용·사용량 관리 방안), 부분 충족 5개(격리 환경에서만 검증), 미충족 7개. 세부 판정은 [출시 체크리스트](launch-checklist.md).

## 변경 파일

| 영역 | 파일 |
| --- | --- |
| DB | `supabase/migrations/20261205_daylog_operations.sql`, `supabase/rollback/20261205_daylog_operations_rollback.sql` |
| 서버 | `routes/daylog-ops.js`(신규), `routes/daylog.js`, `routes/daylog-api.js`, `routes/daylog-community.js`, `routes/daylog-voyages.js`, `routes/seo.js`, `lib/daylog-places.js`, `lib/daylog-policies.js`(신규), `lib/public-events.js`, `lib/seo.js`, `lib/supabase.js`, `server.js` |
| 브라우저 | `public/js/daylog/operations.js`(신규), `app.js`, `community.js`, `editor.js`, `map.js`, `voyage.js`, `public/js/auth.js`(+ 빌드 결과 `auth.bundle.js`), `public/css/daylog-community.css` |
| 검증 | `test/daylog-operations.test.js`(신규), `scripts/verify-daylog-phase5.js`(신규), `scripts/verify-daylog-live.js`(신규), `scripts/measure-daylog-performance.js`(신규), `scripts/test-ci.js`(신규), `scripts/daylog-browser-fixture.js`, `scripts/daylog-test-database.js` |
| 배포 | `docs/daylog-phase5/github-workflow/ci.yml`(신규 — `.github/workflows/ci.yml`로 옮겨야 함, 원격 도구로는 `.github` 폴더에 쓸 수 없음), `vercel.json`, `package.json`, `.env.example` |
| 문서 | `docs/daylog-phase5/README.md`, `launch-checklist.md`, `content-tracker.csv`, `performance.json`, `screenshots/` |

참고 출처: [카카오 쿼터](https://developers.kakao.com/docs/latest/ko/getting-started/quota) · [카카오맵 API FAQ(저장·길찾기 정책)](https://devtalk.kakao.com/t/faq-api/125610) · [로컬 API 캐싱 정책 답변](https://devtalk.kakao.com/t/api/150800) · [네이버 지역 검색 API](https://api.ncloud-docs.com/docs/naver-api-hub-search-local) · [네이버 Maps](https://www.gov-ncloud.com/product/applicationService/maps) · [Google Maps 요금 범주](https://developers.google.com/maps/billing-and-pricing/pricing-categories) · [Google 내비게이션 커버리지](https://developers.google.com/maps/documentation/navigation/connect/coverage) · [브이월드 지오코더(공공데이터포털)](https://www.data.go.kr/data/15101106/openapi.do) · [공공누리 유형](https://www.mcst.go.kr/kor/s_open/kogl/koglType.jsp?pTab=01) · [Supabase 요금](https://supabase.com/pricing) · [Supabase 청구 FAQ](https://supabase.com/docs/guides/platform/billing-faq) · [Vercel Fair Use](https://vercel.com/docs/limits/fair-use-guidelines)
