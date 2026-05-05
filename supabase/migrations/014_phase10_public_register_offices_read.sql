-- Phase 10 - Allow public registration to read active offices

-- Grant read capability to anon role (RLS still applies).
grant select on public.offices to anon;

-- Public users can only read active offices.
drop policy if exists "offices_select_public_active" on public.offices;
create policy "offices_select_public_active"
  on public.offices
  for select
  to anon
  using (is_active = true);
