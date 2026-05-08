-- stock_thresholds had RLS policies but no table privileges for authenticated.
-- Without GRANT, PostgREST returns 42501 "permission denied for table stock_thresholds"
-- on DELETE (and can affect INSERT/UPDATE depending on cluster defaults).

grant select, insert, update, delete on public.stock_thresholds to authenticated;
