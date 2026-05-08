-- Phase 10 - Allow deleting service orders for manager roles in office scope
drop policy if exists "service_orders_delete_supervisor_plus" on public.service_orders;
create policy "service_orders_delete_supervisor_plus"
  on public.service_orders
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
      and (
        private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and a.office_id = private.current_office_id()
        )
      )
    )
  );
