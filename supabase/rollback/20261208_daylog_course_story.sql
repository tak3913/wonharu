begin;
drop function public.daylog_course_story_rate(text,integer);
drop function public.daylog_course_story_journals(text);
drop function public.daylog_public_journal(uuid);
alter function public.daylog_public_journal_base(uuid) rename to daylog_public_journal;
grant execute on function public.daylog_public_journal(uuid) to anon,authenticated;
drop function public.daylog_save_course(uuid,integer,jsonb,boolean);
drop function public.daylog_course_content(uuid,boolean);
alter function public.daylog_save_course_base(uuid,integer,jsonb,boolean) rename to daylog_save_course;
grant execute on function public.daylog_save_course(uuid,integer,jsonb,boolean) to authenticated;
alter function public.daylog_course_content_base(uuid,boolean) rename to daylog_course_content;
-- Retain published metadata and the private ratings table for a later upgrade.
commit;
