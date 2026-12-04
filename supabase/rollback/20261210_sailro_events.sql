-- 20261210_sailro_events.sql 되돌리기. 기록된 행동 데이터가 함께 지워지므로 필요하면 먼저 내보낸다.
begin;
drop view if exists public.sailro_course_funnel;
drop table if exists public.sailro_events;
commit;
