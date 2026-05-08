-- Phase 8 - Offices management permissions
-- Allow admin and superuser to create/update offices

drop policy if exists "offices_write_superuser" on public.offices;
drop policy if exists "offices_write_admin_plus" on public.offices;

create policy "offices_write_admin_plus"
  on public.offices
  for all
  to authenticated
  using (private.current_role() in ('superuser', 'admin'))
  with check (private.current_role() in ('superuser', 'admin'));

grant select, insert, update on public.offices to authenticated;
