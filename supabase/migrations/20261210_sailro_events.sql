-- 세일로 2주 검증: 익명 행동 기록 테이블 1개 + 코스별 퍼널 뷰 1개.
-- 상태: 2026-12-04 운영 적용 완료(사용자가 Supabase SQL Editor에서 실행, "Success. No rows returned").
-- 되돌리기: supabase/rollback/20261210_sailro_events.sql
-- 개인정보: 브라우저에서 만든 무작위 ID(anon_id)만 저장한다. 계정 ID, 이메일, IP, 위치는 저장하지 않는다.
begin;

create table if not exists public.sailro_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  anon_id text not null check (anon_id ~ '^[0-9a-z-]{8,64}$'),
  name text not null check (name in (
    'event_view', 'course_view', 'course_save_dated', 'course_save_undated', 'course_share_kakao', 'course_share_copy',
    'shared_link_open', 'trip_start', 'stop_check', 'trip_complete', 'visit_survey')),
  course_id text check (course_id is null or course_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(course_id) <= 96),
  event_id text check (event_id is null or length(event_id) <= 96),
  share_id text check (share_id is null or share_id ~ '^[0-9a-z]{4,16}$'),
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 2048)
);
create index if not exists sailro_events_course on public.sailro_events (course_id, name, created_at);
create index if not exists sailro_events_share on public.sailro_events (share_id) where share_id is not null;
create index if not exists sailro_events_created on public.sailro_events (created_at);

-- 웹 서버(service_role)만 쓰고 읽는다. 브라우저 anon/authenticated 키로는 접근할 수 없다.
alter table public.sailro_events enable row level security;
revoke all on public.sailro_events from public, anon, authenticated;

-- 코스별 퍼널: 열람 → 날짜 저장 → 공유 → 공유 링크 열림 → 출발 → 완료 (고유 익명 ID 수)
create or replace view public.sailro_course_funnel with (security_invoker = true) as
select
  course_id,
  count(distinct anon_id) filter (where name = 'course_view') as viewed,
  count(distinct anon_id) filter (where name = 'course_save_dated') as saved_with_date,
  count(distinct anon_id) filter (where name in ('course_share_kakao', 'course_share_copy')) as shared,
  count(distinct share_id) filter (where name in ('course_share_kakao', 'course_share_copy')) as share_links,
  count(distinct anon_id) filter (where name = 'shared_link_open') as shared_link_opened,
  count(distinct anon_id) filter (where name = 'trip_start') as trip_started,
  count(distinct anon_id) filter (where name = 'trip_complete') as trip_completed,
  count(distinct anon_id) filter (where name = 'visit_survey') as surveyed,
  min(created_at) as first_seen,
  max(created_at) as last_seen
from public.sailro_events
where course_id is not null
group by course_id;
revoke all on public.sailro_course_funnel from public, anon, authenticated;

commit;
