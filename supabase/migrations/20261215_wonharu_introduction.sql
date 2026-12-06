begin;

alter table public.wonharu_days
  add column introduction text not null default ''
  check (char_length(introduction) <= 140);

commit;
