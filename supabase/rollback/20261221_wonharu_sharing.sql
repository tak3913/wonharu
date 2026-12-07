begin;
update public.wonharu_days set visibility = 'private'
where visibility = 'unlisted' or (visibility = 'public' and hide_location);
alter table public.wonharu_days
  drop constraint wonharu_days_visibility_check,
  add constraint wonharu_days_visibility_check check (visibility in ('private', 'public')),
  drop column hide_location;
commit;
