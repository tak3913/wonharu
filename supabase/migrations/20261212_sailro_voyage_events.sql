begin;

-- Keep the existing analytics rows and access policies.
alter table public.sailro_events drop constraint sailro_events_name_check;
alter table public.sailro_events add constraint sailro_events_name_check check (name in (
  'event_view', 'course_view', 'course_save_dated', 'course_save_undated', 'course_share_kakao', 'course_share_copy',
  'shared_link_open', 'trip_start', 'stop_check', 'trip_complete', 'visit_survey', 'journal_publish'
));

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
  max(created_at) as last_seen,
  count(distinct anon_id) filter (where name = 'journal_publish') as journals_published,
  count(distinct anon_id) filter (where name = 'stop_check' and props->>'flow' = 'voyage') as photo_visitors
from public.sailro_events
where course_id is not null
group by course_id;

commit;
