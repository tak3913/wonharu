-- 세일로 2주 검증: 웹 서버가 공개(anon) 키로 행동 기록을 '추가만' 할 수 있게 한다.
-- 이유: Vercel에 SUPABASE_SERVICE_ROLE_KEY가 없어도 기록이 남도록. 읽기·수정·삭제 권한은 주지 않는다(퍼널은 SQL Editor나 service_role로만 본다).
-- 값 검사는 테이블의 check 제약이 맡는다. 되돌리기: supabase/rollback/20261211_sailro_events_insert.sql
begin;
grant insert on public.sailro_events to anon, authenticated;
drop policy if exists sailro_events_insert_only on public.sailro_events;
create policy sailro_events_insert_only on public.sailro_events for insert to anon, authenticated with check (true);
commit;
