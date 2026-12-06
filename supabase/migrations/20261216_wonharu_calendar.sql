begin;

alter table public.wonharu_days
  add column if not exists day_kind text check (day_kind in ('plan', 'record'));

create index if not exists wonharu_days_owner_calendar_idx
  on public.wonharu_days (owner, calendar_date, id)
  where calendar_date is not null;

commit;
