# 덕질달력 Phase 3 통합 개발 결과

확인일: 2026-11-11 (Asia/Seoul)

## 현재 상태

**코드와 1건 시험 수집 검증을 완료했다.** 사용자가 두 SQL을 Supabase SQL Editor에 적용하고 읽기 전용 사후 점검 8개가 모두 `true`라고 확인했다. 이후 서비스 역할 REST 스키마에서도 수집 RPC가 존재함을 확인했다. `PF305934` 한 건을 `draft`로 저장하고 동일 ID를 다시 수집해 중복 생성이 없음을 검증했다. 운영 자동 스케줄러와 대량 저장은 실행하지 않았다.

## 구현한 기능

| 영역 | 결과 | 주요 파일 |
| --- | --- | --- |
| 수도권 KOPIS 수집 | 목록 페이지·공연 상세·시설 상세 조회, 공식 법정동 코드와 주소 대조, 서울·경기·인천 판정, 제한 재시도, 초안 매핑, 중복·변경 판정, 일부 실패 기록 | `lib/ingestion/kopis-source.js`, `lib/ingestion/kopis-runner.js`, `lib/ingestion/kopis-mapping.js`, `lib/ingestion/metropolitan-regions.js` |
| 수집 명령 | 수동·증분·재검증 모드, 기간·페이지·행 제한, 최대 3개 ID 시험 범위, 쓰기 활성화 게이트, 단일 서버의 동시 실행 잠금 | `scripts/ingest-kopis.js`, `lib/ingestion/run-lock.js`, `lib/ingestion/supabase-store.js` |
| DB 공개 조회 API | 게시 상태와 검증된 수도권 장소를 강제한 목록·상세, 월·날짜·지역·시/군/구·키워드·장르·페이지·정렬 조회. 비공개 출처 원문은 응답에서 제외 | `lib/public-events.js`, `routes/events.js`, `routes/regions.js`, `server.js` |
| 화면 연결 | 보라색 디자인 유지, 수도권 지역 필터, 경기 상위 시와 하위 구 선택, 검색과 조합, 공연 카드·상세·날짜 모달·내 달력·찜 연결. DB가 비어 있어도 기존 KOPIS·문화정보 API를 계속 표시 | `public/index.html`, `public/js/app.js`, `public/css/refinements.css` |
| 사후 검증 SQL | 카테고리·RPC 실행 권한·RLS·공개 정책 등 8개 읽기 전용 게이트 | `supabase/postflight_phase3_c2.sql` |

DB 행사와 외부 KOPIS 행사는 출처 ID로 중복 표시를 줄인다. DB의 `published` 행사만 공개 조회되며 `draft`, `archived`, 미검증 장소는 제외된다. KOPIS 시작·종료일은 **공연 기간**으로만 취급하고 실제 회차를 만들지 않는다. 공연 형태 미확정 값은 `unknown`이며 KOPIS 장르 원문을 보존한다. 개인 일정과 찜은 기존 브라우저 저장을 유지한다. Supabase 개인 일정 동기화는 관련 테이블·인증 정책이 확정되지 않아 운영 DB에 추가하지 않았다.

## 운영 DB와 SQL 상태

2026-11-11 시험 저장 **전** 서비스 키의 읽기 전용 HEAD/COUNT에서 9개 관련 테이블 모두 HTTP 200·0건이었다. 사용자 제공 [사전 점검 SQL](../supabase/preflight_phase3_c2.sql)의 요약 게이트 9개는 모두 `true`, 핵심 6개 테이블 비어 있음과 누락 컬럼 없음이 확인됐다. 사용자는 두 SQL 적용 후 [사후 점검 SQL](../supabase/postflight_phase3_c2.sql)의 8개 게이트가 모두 `true`임을 확인했다. 서비스 역할의 REST OpenAPI 스키마에서 `/rpc/ingest_kopis_metropolitan_event` 경로가 나타남을 별도로 확인했다. 카테고리 CHECK와 세부 함수 권한의 SQL Editor 결과는 사용자의 8개 게이트 확인에 근거한다.

승인된 SQL 원문은 변경하지 않았다. 적용 순서와 SHA-256:

1. [일반 공연 카테고리](../supabase/migrations/20261110_performance_category_draft.sql) — `7f4ed1026e43e8179ac26b435be3a7ea233f4a62c82f61f21d50115e890d9229`: `performance`와 공연 형태 CHECK 추가.
2. [KOPIS 원자적 저장 RPC](../supabase/migrations/20261110_kopis_ingestion_rpc.sql) — `952eff8dee4ce7b06dc640d8873bae6f6f8948de9beb38b93d921728c7b93681`: `service_role` 전용 `SECURITY INVOKER` 함수 생성.

각 파일은 단일 트랜잭션이다. 기존 행 삭제, RLS 완화, 자동 공개는 포함하지 않는다. 임시 PGlite DB에서 두 SQL의 적용·RPC 중복 및 관리자 수정 보호·[롤백 초안](../supabase/rollback_phase3_c2_draft.sql)·[사후 점검](../supabase/postflight_phase3_c2.sql)을 검증했다. **운영 DB의 두 SQL은 사용자가 SQL Editor에서 적용했다.** 이 작업에서는 SQL을 재실행하거나 롤백하지 않았다.

## 수집 및 검증 결과

- 기존에 검증한 첫 시험 후보: KOPIS `PF305934`, 시설 `FC004482`, 2026-11-14, 서울특별시 종로구. 예상 저장 상태는 `category=performance`, `performance_form=unknown`, `publication_status=draft`, `location_status=unverified`다. 수원·인천의 검증된 첫 시험 후보는 없다.
- `PF305934` 1건 dry-run: 후보 1, 서울 1, 신규 예정 1, 중복 예상 0, 오류 0. 첫 조회의 간헐적 상세 HTTP 400은 제한 재시도 코드 추가 후 재실행에서 성공했다.
- 동일 ID **첫 실제 저장:** 신규 공연 1건, 실패 0건. **재수집:** 신규·수정 0건, 중복 1건, 변경 없음 1건, 실패 0건. 두 실행은 모두 `ingestion_runs.status=success`다. 쓰기 플래그는 명령 한 번에만 적용했으며 `.env`나 운영 스케줄러에는 저장하지 않았다.
- 2026-11-10~16의 제한된 재검증 dry-run(목록 2페이지·페이지당 5행): 후보 10, 서울 6, 경기 1, 인천 0, 수도권 외 3, 신규 예정 7. 실패 1은 설정한 **페이지 상한 도달** 기록이며 데이터 저장은 0이다. 이 수치는 대량 수집의 예상 건수로 사용하지 않는다.
- `npm test`: **38/38 통과**. 소켓을 여는 기존 테스트 두 개는 기본 샌드박스에서 `EPERM`이었고, 정상 네트워크 권한으로 재실행하자 통과했다.
- 로컬 서버 `http://localhost:4101`에서 `/api/regions`는 94개 지역 코드를 반환했고, 운영 DB가 비어 있어 `/api/events` 월·날짜 조회는 0건이었다. 기존 외부 API의 2026년 11월 공연·전시 목록과 상세는 표시됐다. 브라우저에서 경기→수원시→하위 구 선택, 날짜 모달, 달력 저장·삭제, 찜 토글, 로그인 창, 390px 모바일 표시를 확인했다. 시험 브라우저의 저장 항목은 삭제했다.
- 재수집 후 운영 DB 행 수: `events` 1, `venues` 1, `event_sources` 1, `venue_sources` 1, `ingestion_runs` 2, `ingestion_run_items` 0, `event_occurrences` 0. 출처 `PF305934`는 1행이며 `needs_review=false`; 공연은 `category=performance`, `publication_status=draft`, `performance_form=unknown`이다. 익명 사용자에게 `events`는 0행, `event_sources`와 `ingestion_runs` 직접 조회는 HTTP 401로 차단됐다.
- 운영 DB 연결을 사용하는 로컬 API에서 `/api/regions`는 94건, `/api/events` 월·날짜 검색은 0건, 저장된 초안의 `/api/events/:id`는 404다. 기존 `/api/shows`와 `/api/exhibitions`는 2026-11 월 조회에서 각각 HTTP 200·30건을 반환했다.
- 추가 후보 읽기 전용 확인: 인천 `PF305675`·`PF305639`의 KOPIS 시설 주소는 개편 전 `인천광역시 서구 ... (청라동)`이다. [인천광역시 공식 자료](https://www.incheon.go.kr/mayor_8/MA040101/view?curPage=3&repSeq=DOM_0000000015794845)는 현재 청라동을 서해구로 표기한다. `lib/ingestion/metropolitan-regions.js`에서 **괄호 안에 청라동이 명시된 옛 서구 주소에만** 이 변경을 반영했고 원본 주소는 보존한다. 다른 옛 서구 주소는 계속 검토 대기다. 수정 후 인천 2건은 2페이지·2건 제한 dry-run에서 검증됐고, 경기 안산 `PF305872`는 1페이지·1건 제한 dry-run에서 검증됐다. 세 건 모두 예상 신규이며 **실제 저장 0건**이다.

## 남은 운영 작업

두 SQL의 적용과 1건 시험 저장은 끝났다. 시험에는 `KOPIS_INGESTION_WRITE_ENABLED=true`와 `KOPIS_POSTFLIGHT_CONFIRMED=true`를 명령 프로세스에만 일시 적용했다. 현재 `.env`에 해당 플래그를 추가하지 않았으며, `KOPIS_FULL_INGESTION_WRITE_ENABLED`도 계속 비활성이다. 비밀 키는 출력하거나 전달하지 않았다.

```sh
npm run ingest:kopis -- --start 2026-11-10 --end 2026-11-16 --trial --ids PF305934 --limit 1 --max-pages 1 --pages 1 --write
```

위 명령을 두 번 실행해 행 수와 출처 유일성을 확인했다. 행사 공개 상태는 계속 `draft`다. 대량 운영 저장과 자동 스케줄러는 활성화하지 않았다. 자동 수집은 운영 환경에서 별도 스케줄러가 이 CLI를 정기 호출하도록 설계했으며, 증분 수집에는 `--mode incremental`, 전체 재검증에는 `--mode revalidate --start ... --end ...`를 사용한다. 중단 후 같은 기간을 재실행하는 방식으로 복구하고, `ingestion_runs`와 `ingestion_run_items`에서 실패를 확인한다. 다중 서버에서 실행할 때는 현재 로컬 PID 잠금만으로 충분하지 않아 외부 단일 실행 장치가 필요하다.

## 다음 우선순위

1. 검증된 경기 안산·인천 서해구 후보를 관리자 검토 대상으로 유지. 추가 실제 저장과 대량 수집은 별도 승인 범위로 둔다.
2. 관리자 승인 흐름을 구현하고 장소·행사를 검증한 뒤 공개 행사 데이터로 조회 API 및 UI를 검증.
3. 개인 일정의 Supabase 동기화가 필요하면 인증·테이블·RLS를 별도로 설계하고 검증.
