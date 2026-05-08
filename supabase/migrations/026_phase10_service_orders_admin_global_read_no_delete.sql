-- Phase 10 - service orders scope and delete hardening.
-- Admin/supervisor can read globally (cross-office).
-- Only superuser can delete service order records.

drop policy if exists "service_orders_select_own_office" on public.service_orders;
create policy "service_orders_select_own_office"
  on public.service_orders
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or private.current_role() in ('admin', 'supervisor')
      )
    )
  );

drop policy if exists "service_order_signatures_select_via_service_order" on public.service_order_signatures;
create policy "service_order_signatures_select_via_service_order"
  on public.service_order_signatures
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.service_orders so
      join public.appointments a on a.id = so.appointment_id
      where so.id = service_order_signatures.service_order_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or private.current_role() in ('admin', 'supervisor')
      )
    )
  );

drop policy if exists "service_orders_delete_supervisor_plus" on public.service_orders;
drop policy if exists "service_orders_delete_policy" on public.service_orders;
create policy "service_orders_delete_superuser_only"
  on public.service_orders
  for delete
  to authenticated
  using (private.current_role() = 'superuser');
