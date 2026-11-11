-- READ ONLY. Paste this whole query into Supabase SQL Editor and share its result grid.
-- Shows only schema definitions; no event rows, account details or keys.
select 'constraint' as kind, 'venues.' || c.conname as name,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'public.venues'::regclass
  and c.conname in ('venues_address_check','venues_check1','venues_district_check','venues_check')
union all
select 'policy' as kind, p.tablename || '.' || p.policyname as name,
  format('command=%s; roles=%s; using=%s; with_check=%s',
    p.cmd, p.roles, p.qual, p.with_check) as definition
from pg_policies p
where p.schemaname = 'public' and p.tablename in
  ('event_admins','event_occurrences','event_sources','event_submissions',
   'events','ingestion_runs','venues')
order by kind, name;
