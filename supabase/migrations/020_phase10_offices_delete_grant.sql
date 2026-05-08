-- Phase 10 fix - allow authenticated role to execute DELETE on offices.
-- RLS policy "offices_delete_superuser" still restricts actual deletion to superuser.

grant delete on public.offices to authenticated;
