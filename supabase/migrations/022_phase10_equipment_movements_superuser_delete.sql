-- Phase 10 - allow superuser to remove erroneous equipment movements.
-- This is intentionally restricted to superuser.

drop policy if exists "equipment_movements_delete_superuser_only" on public.equipment_movements;

create policy "equipment_movements_delete_superuser_only"
  on public.equipment_movements
  for delete
  to authenticated
  using (private.current_role() = 'superuser');

grant delete on public.equipment_movements to authenticated;
