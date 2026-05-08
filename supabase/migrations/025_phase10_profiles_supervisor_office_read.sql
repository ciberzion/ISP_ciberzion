-- Phase 10 - broaden profile read scope for admin/supervisor.
-- Needed so admin/supervisor can consult global agenda technicians/offices.

drop policy if exists "profiles_select_superuser_admin" on public.profiles;

create policy "profiles_select_superuser_admin"
  on public.profiles
  for select
  to authenticated
  using (
    private.current_role() = 'superuser'
    or private.current_role() = 'admin'
    or private.current_role() = 'supervisor'
  );
