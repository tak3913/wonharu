begin;

alter table public.wonharu_days
  drop constraint wonharu_days_category_check,
  add constraint wonharu_days_category_check check (category in ('date', 'dog', 'solo', 'everyday')),
  add column calendar_date date,
  add column cover jsonb,
  add column source_day text,
  add column revision integer not null default 1 check (revision > 0);

create index wonharu_public_theme on public.wonharu_days (category, created_at desc, id)
where visibility = 'public';

commit;
