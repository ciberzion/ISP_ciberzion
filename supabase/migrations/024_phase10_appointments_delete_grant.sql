-- Phase 10 fix - allow authenticated role to execute DELETE on appointments.
-- RLS policies still enforce who can actually delete.

grant delete on public.appointments to authenticated;
