-- Phase 8 extension - allow "user" role to read agenda in own office

drop policy if exists "appointments_select_own_appointments" on public.appointments;
create policy "appointments_select_own_appointments"
  on public.appointments
  for select
  to authenticated
  using (
    technician_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor', 'user')
      and office_id = private.current_office_id()
    )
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
      where a.id = appointment_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor', 'user')
          and a.office_id = private.current_office_id()
        )
      )
    )
  );
