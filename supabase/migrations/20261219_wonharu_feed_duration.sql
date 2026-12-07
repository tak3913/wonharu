begin;

alter table public.wonharu_days
  add column if not exists duration_minutes integer generated always as (
    case
      when jsonb_typeof(stops -> 0 -> 'start') = 'number' and jsonb_typeof(stops -> -1 -> 'end') = 'number'
      then (stops -> -1 ->> 'end')::integer - (stops -> 0 ->> 'start')::integer
    end
  ) stored;

commit;
