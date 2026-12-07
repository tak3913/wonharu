alter table public.wonharu_days
  drop constraint wonharu_days_visibility_check,
  add constraint wonharu_days_visibility_check check (visibility in ('private', 'unlisted', 'public')),
  add column hide_location boolean not null default false;
