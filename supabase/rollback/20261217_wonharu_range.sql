begin;
alter table public.wonharu_days drop constraint if exists wonharu_days_range_check;
alter table public.wonharu_days drop column if exists range_end, drop column if exists range_start;
commit;
