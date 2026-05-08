-- Reinforce privileges (idempotent if 017 already ran).
grant select, insert, update, delete on public.stock_thresholds to authenticated;

-- Explicit DELETE policy (same rule as write policy) — avoids ambiguity with FOR ALL + PostgREST.
drop policy if exists "stock_thresholds_delete_admin_plus" on public.stock_thresholds;

create policy "stock_thresholds_delete_admin_plus"
  on public.stock_thresholds
  for delete
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      private.current_role() = 'superuser'
      or office_id = private.current_office_id()
    )
  );
