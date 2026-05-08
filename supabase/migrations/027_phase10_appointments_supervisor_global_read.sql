-- Phase 10 - agenda visibility: admin/supervisor can read appointments globally.
-- Keeps write rules unchanged (create/update/delete policies are still separate).

drop policy if exists "appointments_select_own_appointments" on public.appointments;
create policy "appointments_select_own_appointments"
  on public.appointments
  for select
  to authenticated
  using (
    technician_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or private.current_role() in ('admin', 'supervisor')
  );

drop policy if exists "appointment_reschedules_select_via_appointment" on public.appointment_reschedules;
create policy "appointment_reschedules_select_via_appointment"
  on public.appointment_reschedules
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = appointment_reschedules.appointment_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or private.current_role() in ('admin', 'supervisor')
      )
    )
  );
