# Phase 3-B KOPIS 수도권 공연 수집기 구현 결과

작성일: 2026-11-10. **운영 Supabase에 공연 데이터나 신규 SQL을 쓰지 않았다.**

## 1. 구현 파일

| 파일 | 역할 |
| --- | --- |
| `lib/ingestion/kopis-source.js` | KOPIS 목록·공연 상세·공연시설 상세 요청, 31일 단위 분할, 페이지당 최대 100건, 최대 3회 제한 재시도 |
| `lib/ingestion/metropolitan-regions.js` | 공연시설 상세 주소를 공식 법정동 시·군·구 코드와 대조 |
| `data/metropolitan-legal-dong-20260630.json` | 국토교통부 2026-06-30 전국 법정동 자료에서 추출한 수도권 상위 지역 코드 94건 |
| `lib/ingestion/kopis-mapping.js` | 공연·공연장·출처 초안 및 검토 대기 사유 생성 |
| `lib/ingestion/kopis-runner.js` | 전 페이지 순회, 공연장 ID별 조회 캐시, 집계, dry-run, 수집 실패 격리 |
| `lib/ingestion/supabase-store.js` | 서버 전용 Supabase 읽기·수집 이력 및 단일 RPC 호출 경계 |
| `scripts/ingest-kopis.js` | 수동 실행 CLI. 기본값은 dry-run |
| `supabase/migrations/20261110_kopis_ingestion_rpc.sql` | **미적용 검토용** 원자적 저장 함수 |
| `config/kopis-venue-categories.example.json` | 공연장별 실내/거리 공연 분류 근거 파일 예시 |
| `test/kopis-ingestion.test.js` | 지역·페이지·실패·중복·변경·dry-run 테스트 |
| `test/kopis-rpc.test.js` | 임시 PGlite DB에서 RPC 원자성·중복·관리자 수정 보호 검증 |
| `package.json`, `package-lock.json`, `.env.example` | 수동 명령, 테스트 의존성, 서버 전용 설정 예시 |

기존 `lib/kopis.js`, 공연·전시 라우트, UI, Supabase 기존 테이블 및 RLS는 변경하지 않았다.

## 2. 수집 순서와 데이터 근거

공연 목록을 기간별 31일 이하 창으로 나누어 페이지당 최대 100건씩 끝까지 읽는다. `mt20id`의 공연 상세를 조회한 뒤 `mt10id`의 공연시설 상세를 조회한다. 공연시설의 `adres`만 지역 근거로 사용한다. KOPIS 목록의 `area`나 공연장 이름으로 지역을 확정하지 않는다. KOPIS 공개 API의 공연 상세와 공연시설 상세 필드가 실제로 `mt10id`, `adres`, `la`, `lo` 등을 반환하는지 2026-11-10에 읽기 전용 1건 조회로 확인했다. 전체 기간의 실수집은 하지 않았다.

원본 출처는 `(provider='kopis', mt20id)`와 `(provider='kopis', mt10id)`로 구분한다. 공연 기간은 `events.start_date/end_date`에만 넣고 `event_occurrences`는 생성하지 않는다. 신규 공연은 검토용 RPC에서 `draft`로 만든다. 장소의 `region_status`는 공식 코드와 주소 앞부분이 일치하면 `verified`로 두지만, 도로명·번지까지 별도 검증하지 않았으므로 `location_status`는 `unverified`로 둔다. 따라서 관리자 검증 전 공개 조건을 충족하지 않는다.

### 공식 지역 코드

국토교통부의 [전국 법정동 공개 자료](https://www.data.go.kr/data/15063424/fileData.do) 중 서울·경기·인천의 시·군·구 상위 코드 94건을 보관했다. 경기도 `수원시 영통구`는 `수원시=4111000000`, `수원시영통구=4111700000`로 연결한다. 자료 기준일은 2026-06-30이다. 행정구역 개편 시 파일을 다시 생성하고 테스트해야 한다. 주소에 없는 시·군·구를 공연장명이나 KOPIS `area`로 보충하지 않는다.

현재 DB 카테고리는 `festival`, `flea_market`, `street_performance`, `indoor_performance`뿐이다. KOPIS의 장르나 공연시설 등록 사실만으로 실내/거리 여부를 확정할 수 없으므로, 근거 URL이 있는 `mt10id`별 분류 파일을 주지 않은 공연은 `unverified_category`로 검토 대기한다. 분류 파일 예시:

```json
{
  "FC123456": {
    "category": "indoor_performance",
    "evidenceUrl": "https://공식-공연장-시설안내-주소"
  }
}
```

이 예시는 실제 공연장 판정을 뜻하지 않는다. 운영용 분류는 공식 시설 설명을 확인한 후 작성해야 한다. 또는 별도 승인 후 DB에 일반 공연 카테고리를 추가할 수 있다.

## 3. 중복·변경·관리자 편집 보호

목록 안의 중복 `mt20id`를 제거하고 시설 상세는 `mt10id`별로 한 번 조회한다. DB의 `event_sources(provider, external_id)` 및 `venue_sources(provider, external_id)` 유일 제약을 사용한다. 검토용 RPC는 PostgreSQL 트랜잭션 안에서 공연·장소·출처를 함께 처리하고 동일 외부 ID에 자문 잠금을 사용한다. Supabase REST 요청 여러 개를 하나의 트랜잭션으로 취급하지 않는다.

`source_snapshot`은 최신 KOPIS 매핑, `last_applied_snapshot`은 마지막으로 자동 적용한 필드값이다. draft의 필드는 현재 값이 마지막 자동 적용값과 같은 경우에만 갱신한다. 관리자가 고친 필드와 장소는 덮어쓰지 않고 `needs_review`로 남긴다. published/archived 행사의 공개 필드는 자동 갱신하지 않는다. 기존 시설 행도 자동 덮어쓰지 않는다. 원본 시설 변경은 검토 대상으로 남긴다. 이 SQL은 임시 PGlite DB에서 실행했으나 실제 Supabase 권한과 운영 환경에서는 검증하지 않았다.

## 4. Dry-run 실행

`.env`에 `KOPIS_API_KEY`가 있으면 다음을 실행한다. 기본값은 dry-run이며 DB 쓰기 호출은 없다.

```sh
npm run ingest:kopis -- --start 2026-11-10 --end 2026-11-10
```

검증된 공연장 분류 파일이 있으면 `--categories /절대/경로/categories.json`을 추가한다. 결과는 기간, 후보, 서울·경기·인천, 수도권 외, 주소 미확인, 검토 대기, 중복 예상, 신규·갱신 예정, 오류 건수다. `SUPABASE_SERVICE_ROLE_KEY`가 없으면 DB의 기존 출처를 읽을 수 없어 `duplicateEstimate`는 `null`로 표시한다. `null`을 0건으로 해석하면 안 된다. dry-run은 키가 있더라도 DB 읽기만 수행한다.

실제 저장 모드는 `--write` 외에 `KOPIS_INGESTION_WRITE_ENABLED=true`, `KOPIS_POSTFLIGHT_CONFIRMED=true`, `SUPABASE_SERVICE_ROLE_KEY`가 모두 필요하도록 막았다. **현재는 이 설정을 켜거나 `--write`를 실행하지 않는다.** RPC가 운영 DB에 미적용이므로 저장은 아직 준비되지 않았다.

## 5. 수집 이력

승인 후 저장 모드는 `ingestion_runs`에 시작·종료 시각, 대상 기간, 신규·갱신·변경 없음·제외·실패·중복 건수를 기록한다. 제외/검토 대기/실패 항목은 `ingestion_run_items`에 사유 코드를 기록한다. 한 공연 상세가 실패해도 다음 공연을 처리하며, 목록 페이지 실패는 해당 기간 창의 나머지 페이지를 중단하고 오류로 기록한다. 실행 결과가 부분 실패 또는 검토 대기를 포함하면 `partial`이다. 일시적 HTTP 429/5xx와 연결 실패는 최대 3회 재시도한다.

## 6. 검증 결과

- `npm test`: **27/27 통과**. 기존 공연·전시·서울 어댑터 회귀 테스트 포함.
- 새 테스트: 서울, 수원시 영통구, 인천, 수도권 외 제외, 주소 미확인, 분류 근거 부재, 날짜와 회차 분리, 31일 분할, 100건 제한, HTTP 재시도, 페이지 순회, 일부 실패, 외부 ID 중복, 변경, published 검토, 시설 ID 캐시, dry-run 쓰기 0회.
- 실제 KOPIS 읽기 전용 1건: 목록·공연 상세·시설 상세 응답 필드 확인. 키나 공연 원문은 출력하지 않았다.
- 실제 KOPIS dry-run CLI (`2010-01-01` 하루): 후보 4건, 서울 4건, 경기·인천 0건, 분류 근거 부재로 검토 대기 4건, 오류 0건, DB 생성·수정 0건. 이 하루는 전체 수도권 수집 규모를 대표하지 않는다. 서버 전용 키가 없어 DB 중복 예상은 `null`이다.
- 임시 PGlite DB: 기존 서울·수도권 SQL과 신규 RPC SQL 실행. 신규·재수집·변경, 관리자 수정값 보존, published 수정 방지, service role 게이트, 동일 `mt10id` 공연장 재사용, 잘못된 날짜 입력의 전체 롤백, 회차 0건 검증.
- 실제 Supabase INSERT/UPDATE: **0회**. 운영 DB RPC SQL: **미적용**. Supabase 운영 권한·RLS 동작: **미검증**.

## 7. 운영 DB 사후 점검과 추가 SQL

`supabase/postflight_metropolitan_events.sql`은 SELECT 한 번으로 14개 `check_name, passed` 행을 출력한다. **2026-11-10 사용자가 SQL Editor 실행 결과 14개 항목이 모두 `true`라고 보고했다.** 이 결과는 사용자 확인으로 기록하며, 이 작업에서 결과표를 직접 읽어 재검증하지는 않았다. 비밀 키, DB 비밀번호, 테이블 데이터는 공유할 필요가 없다.

저장 전에 `supabase/migrations/20261110_kopis_ingestion_rpc.sql`의 별도 승인과 적용이 필요하다. 영향은 `public.ingest_kopis_metropolitan_event` 함수 1개 생성 및 `service_role` 실행 권한 부여다. 기존 테이블·RLS는 변경하지 않는다. 함수 호출 시에는 draft 공연·시설·출처 행을 생성/갱신할 수 있다. 임시 PGlite 검증은 통과했다. 적용 전에는 실제 Supabase 환경에서 권한과 동시 호출의 중복 방지를 추가로 확인해야 한다.

## 8. Phase 3-C 진입 조건

코드 구현과 읽기 전용 확인은 끝났고, 사용자가 운영 DB 사후 점검 14개 항목의 통과를 보고했다. 현재 로컬 `.env`에는 `SUPABASE_SERVICE_ROLE_KEY`가 설정되지 않았다. 실제 수집은 **아직 시작할 수 없다**. RPC SQL 검토·승인·적용, 실제 DB 권한과 동시성 검증, 공연 카테고리 분류 근거, 서버 전용 키 설정, 수집 대상 기간과 예상 규모에 대한 별도 승인이 필요하다. 기존 공개 공연·전시 API와 UI는 계속 현재 경로를 사용한다.
