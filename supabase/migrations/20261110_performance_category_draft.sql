-- PHASE 3-C1 REVIEW ONLY. Apply only after separate approval.
-- Add a general performance category without rewriting legacy categories or rows.
begin;

do $$
begin
  if to_regclass('public.events') is null then
    raise exception 'public.events is missing; stop and review the schema';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.events'::regclass) then
    raise exception 'public.events RLS is disabled; stop and review';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_category_check'
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%festival%'
      and pg_get_constraintdef(oid) like '%flea_market%'
      and pg_get_constraintdef(oid) like '%street_performance%'
      and pg_get_constraintdef(oid) like '%indoor_performance%'
      and pg_get_constraintdef(oid) not like '%''performance''%'
  ) then
    raise exception 'Existing event category check differs; stop and review';
  end if;
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.events'::regclass
      and conname = 'events_performance_form_check'
  ) then
    raise exception 'Performance form check already exists; stop and review';
  end if;
end $$;

alter table public.events drop constraint events_category_check;
alter table public.events add constraint events_category_check
  check (category in ('festival','flea_market','street_performance','indoor_performance','performance'));

-- Keep the source genre string in details.genre. The performance form is a
-- separate classification and must be explicit, including 'unknown'.
alter table public.events add constraint events_performance_form_check
  check (category <> 'performance' or (
    details ? 'performance_form'
    and coalesce(details->>'performance_form','') in ('indoor','outdoor','street','unknown')
  ));

commit;
