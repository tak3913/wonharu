alter table public.wonharu_days
  drop constraint if exists wonharu_days_category_check,
  add constraint wonharu_days_category_check
    check (category in ('date', 'dog', 'solo', 'everyday', 'friends'));
