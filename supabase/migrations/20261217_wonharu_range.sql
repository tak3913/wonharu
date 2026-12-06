begin;

-- 원형표의 시작·끝 시각(분). 둘 다 없으면 0시~24시 한 바퀴.
-- 자정을 넘는 원(예: 20:00~02:00)은 끝이 1440을 넘는다(최대 시작 + 1440).
alter table public.wonharu_days
  add column if not exists range_start smallint,
  add column if not exists range_end smallint;

alter table public.wonharu_days
  drop constraint if exists wonharu_days_range_check,
  add constraint wonharu_days_range_check check (
    (range_start is null and range_end is null)
    or (range_start between 0 and 1439 and range_end - range_start between 180 and 1440)
  );

commit;
