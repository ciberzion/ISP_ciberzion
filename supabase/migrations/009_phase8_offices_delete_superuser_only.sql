-- Phase 8 extension - offices delete restricted to superuser

drop policy if exists "offices_write_admin_plus" on public.offices;
drop policy if exists "offices_insert_admin_plus" on public.offices;
drop policy if exists "offices_update_admin_plus" on public.offices;
drop policy if exists "offices_delete_superuser" on public.offices;

create policy "offices_insert_admin_plus"
  on public.offices
  for insert
  to authenticated
  with check (private.current_role() in ('superuser', 'admin'));

create policy "offices_update_admin_plus"
  on public.offices
  for update
  to authenticated
  using (private.current_role() in ('superuser', 'admin'))
  with check (private.current_role() in ('superuser', 'admin'));

create policy "offices_delete_superuser"
  on public.offices
  for delete
  to authenticated
  using (private.current_role() = 'superuser');
