# 운영 적용 절차: 관리자 등록 + TourAPI 초안 저장

작성일: 2026-11-11, Asia/Seoul. 아래 SQL은 모두 **사용자가 Supabase SQL Editor에서 직접** 실행한다. Claude는 운영 DB를 변경하지 않았다.

- 모든 SQL은 임시 PGlite DB에서 실제 마이그레이션 순서대로 적용해 검증했다(`test/admin-events.test.js`, `test/tour-ingestion.test.js`).
- 대상 프로젝트: `rpfdfdmlnocpfvnvsmuk`(운영). SQL Editor 상단의 프로젝트 이름을 반드시 확인한다.

## 0. 준비

1. 코드를 Git에 반영하고 Vercel 재배포를 마친다. 관리자 화면의 직접 등록·미분류 처리·게시 차단이 새 코드에 들어 있다.
2. Supabase Dashboard → Database → Backups에서 최근 백업이 있는지 확인한다. 무료 플랜이라 자동 백업이 없으면, 변경 전에 Table Editor에서 `events`, `venues`, `event_sources`를 CSV로 내려받아 둔다.
3. 운영 Google 로그인이 되는지 확인한다(Phase 5 남은 항목: Supabase Site URL·Redirect URLs).

## 1. 관리자 계정 UUID 확인

1. https://duck-calender.vercel.app 에서 관리자로 쓸 계정으로 로그인한다(Google 또는 이메일).
2. SQL Editor에서 실행한다(읽기 전용).

   ```sql
   select id, email, created_at, last_sign_in_at
   from auth.users
   where email = '관리자로 쓸 이메일';
   ```

3. 결과가 정확히 **1행**인지 확인하고 `id`(UUID)를 복사한다. 0행이면 1번 로그인부터 다시 하고, 2행 이상이면 중단하고 확인한다.

## 2. 감사 기록 SQL 적용 (Phase 4-B)

1. `supabase/preflight_phase4b.sql` 전체를 실행한다. `*_count`가 아닌 열은 모두 `true`여야 하고, 하나라도 아니면 **중단**한다. `*_count` 열은 참고용이다. Phase 4-B 기준으로 `event_count` 1, `venue_count` 1, `admin_count` 0이 예상되고, `designated_auth_user_count`는 1단계 로그인 후 1이어야 한다.
2. `supabase/migrations/20261111_event_admin_audit_draft.sql` 전체를 붙여넣고 한 번에 실행한다. 파일 안에 `begin; … commit;`이 있어 단일 트랜잭션으로 적용된다.
3. `supabase/postflight_phase4b.sql`을 실행해 모든 열이 `true`인지 확인한다.

## 3. 관리자 권한 부여

1번에서 복사한 UUID **한 개에만** 권한을 준다. 이메일로 권한을 주지 않는다.

```sql
insert into public.event_admins(user_id, granted_by)
values ('복사한-UUID', '복사한-UUID');

select user_id, granted_at from public.event_admins;  -- 정확히 1행인지 확인
```

확인 방법:
- 그 계정으로 `/admin.html`을 열면 작업 화면이 보여야 한다.
- 다른 계정이나 로그아웃 상태로 열면 ‘권한 없음’이나 로그인 화면이 보여야 한다.

## 4. TourAPI 저장 함수 적용

1. `supabase/preflight_tourapi.sql`을 실행한다. 모든 열이 `true`여야 한다(`admin_registered` 포함).
2. `supabase/migrations/20261111_tourapi_ingestion_draft.sql` 전체를 실행한다. 변경 내용:
   - `events` 카테고리에 `unclassified`(미분류)를 추가한다. 미분류는 **DB 제약으로 게시가 불가능**하다.
   - service_role만 실행할 수 있는 `ingest_tourapi_event` 함수를 추가한다. 이 함수는 항상 초안과 미검증 위치로 저장하고, 재수집 때 기존 행사를 덮어쓰지 않고 ‘원본 변경 검토’로만 표시한다.
   - 기존 행, KOPIS 함수, RLS 정책은 바꾸지 않는다.
3. `supabase/postflight_tourapi.sql`을 실행한다. 모든 열이 `true`여야 한다.

되돌리기(초안 저장 전에만):

```sql
begin;
drop function public.ingest_tourapi_event(uuid,jsonb,jsonb,jsonb,jsonb);
alter table public.events drop constraint events_unclassified_not_published_check;
alter table public.events drop constraint events_category_check;
alter table public.events add constraint events_category_check
  check (category in ('festival','flea_market','street_performance','indoor_performance','performance'));
commit;
```

TourAPI 초안을 저장한 뒤에는 미분류 행이 있어 위 제약 복구가 실패한다. 그때는 관리자 화면에서 정리한 뒤 진행한다.

## 5. TourAPI 초안 저장 (맥 터미널)

1. 로컬 `.env`에 추가한다(Vercel에는 넣지 않는다).

   ```
   TOURAPI_INGESTION_WRITE_ENABLED=true
   ```

   `SUPABASE_SERVICE_ROLE_KEY`는 이미 로컬 `.env`에 있다. 이 키는 Vercel이나 브라우저에 절대 넣지 않는다.
2. 먼저 미리보기로 대상을 다시 확인한 뒤 저장한다.

   ```bash
   npm run ingest:tour
   npm run ingest:tour -- --write
   ```

3. 출력의 `created` 건수를 확인한다. 장소명이 없는 행사는 저장하지 않고 수집 이력에만 남는다.
4. 저장이 끝나면 `.env`의 `TOURAPI_INGESTION_WRITE_ENABLED`를 `false`로 되돌려 둔다.

## 6. 관리자 검토 → 게시

`/admin.html` → 공연 목록 → 상태 ‘초안’에서 TourAPI 행사를 연다.

1. 원본 정보에서 **추천 카테고리**, 장르(박람회), 출처, 이미지 저작권 구분을 확인한다.
2. 행사 정보 수정에서 **카테고리를 지정**해 저장한다. 미분류는 게시 버튼이 비활성화된다. 제외할 행사는 초안으로 그대로 둔다(사이트에 보이지 않음).
3. 장소·지역·위치 검증에서 지도로 주소와 좌표를 확인하고 ‘위치를 검증 완료로 표시’한다.
4. 게시 승인 후 공개 사이트를 확인한다.
   - `/events`와 `/events/<id>`가 보이는지
   - 1시간 안에 `/sitemap.xml`에 반영되는지
   - 홈 목록 카드가 상세 페이지로 연결되는지
5. 이미지가 공공누리 3유형(Type3)이면 변경 없이 사용하고, 출처 ‘한국관광공사’를 함께 표시한다.

## 7. 문제 발생 시

- `Service role required`: 로컬 `.env`의 `SUPABASE_SERVICE_ROLE_KEY`가 anon 키로 잘못 들어갔다.
- `Invalid TourAPI event payload`: 코드와 마이그레이션 버전이 다르다. 최신 코드인지 확인한다.
- `TourAPI run is not active`: 이전 실행이 비정상 종료됐다. 다시 실행하면 새 실행이 만들어진다.
- 관리자 화면에서 게시가 안 되는 경우: 카테고리 미분류, 장소 지역·위치 미검증, 감사 SQL 미적용 중 하나다.

## 적용 기록 (2026-11-11)

- 관리자 등록, 감사 기록 SQL, TourAPI 마이그레이션 적용을 사용자가 완료했다. TourAPI 초안 42건을 저장했다(실패 0).
- 사용자 승인 목록에 따라 Claude가 관리자 세션으로 **23건을 게시**했다. 처리 순서: 카테고리 지정 → 위치 검증 → 게시.
  - 축제 6: 서울빛초롱축제, 영주 사과축제, 운정호수공원 불꽃축제, 포천펫스타, 남산 나이트 페스티벌, DMZ OPEN Festival
  - 축제·박람회 7: 비건·할랄뷰티페어, 관광기념품 박람회, 우리술 대축제, 보드게임페스타, 경기미 디저트 페스타, K-라이스페스타, 인천국제디자인페어
  - 플리마켓 4: 광화문 마켓, 컬처라운지 경기 장(場), 오슬로우 빈티지 크리스마스 마켓, 제물포웨이브마켓
  - 길거리 공연 1: 문화가 흐르는 서울광장
  - 실내 공연 4: 국악공연 진연, 페인터즈, 쿼드 〈화염〉, 쿼드 〈서안화차〉
  - 공연(실내·야외 미확인) 1: 안성 남사당 상설공연 ‘곰뱅이텄다’
- 위치 검증 근거:
  - TourAPI 좌표를 OpenStreetMap Nominatim 지오코딩(주소 또는 시설명)과 대조했다. 23건 모두 600m 이내였다.
  - 주소 검색이 도로 중심점으로 잡혀 크게 벗어났던 6건(DDP, SETEC, 킨텍스, 서울광장, 임진각, 남사당 공연장)은 시설명으로 다시 조회해 2~470m 이내임을 확인했다.
- 게시하지 않은 19건은 초안으로 남겼다.
  - 보류 2: 구석구석라이브(장소 ‘서울 전역’), 국립극장 쏙쏙들이페스티벌
  - 전시 4, 의식·투어·기타 12, 장소 불명확 1
  - 기존 KOPIS 초안(광복극장) 1
- 공개 확인 결과:
  - 익명 공개 행사 23건, 감사 기록의 publish 23건(authenticated)
  - `/events` 200(목록 23, 색인 허용), 상세 `/events/<id>` 200(Festival JSON-LD)
  - `/sitemap.xml` URL 25개(홈, 목록, 행사 23)
  - 홈 11월 목록에서 게시 행사 카드가 상세 링크로 연결됨
