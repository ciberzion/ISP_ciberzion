-- 1) Recreate delete policy
drop policy if exists "service_orders_delete_supervisor_plus" on public.service_orders;
create policy "service_orders_delete_supervisor_plus"
  on public.service_orders
  for delete
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
  );

-- 2) Ensure table delete grant exists
grant delete on public.service_orders to authenticated;