-- Phase 10 - Admin: company-wide equipment visibility and cross-office movements.
-- Previously only superuser could SELECT/UPDATE equipment and movement history across offices.
-- Admins need global lookup in Escaneo to avoid duplicate serials and to support cross-office ops.

drop policy if exists "equipment_select_own_office" on public.equipment;
create policy "equipment_select_own_office"
  on public.equipment
  for select
  to authenticated
  using (
    office_id is null
    or office_id = private.current_office_id()
    or private.current_role() in ('superuser', 'admin')
  );

drop policy if exists "equipment_update_own_office" on public.equipment;
create policy "equipment_update_own_office"
  on public.equipment
  for update
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin')
    or (
      private.current_role() = 'supervisor'
      and office_id = private.current_office_id()
    )
  )
  with check (
    private.current_role() in ('superuser', 'admin')
    or (
      private.current_role() = 'supervisor'
      and office_id = private.current_office_id()
    )
  );

drop policy if exists "equipment_movements_select_own_office" on public.equipment_movements;
create policy "equipment_movements_select_own_office"
  on public.equipment_movements
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.equipment e
      where e.id = equipment_movements.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  );

-- Technician / blocks / justifications: same office gate as equipment; allow admin company-wide.

drop policy if exists "technician_assignments_select_own_assignments" on public.technician_assignments;
create policy "technician_assignments_select_own_assignments"
  on public.technician_assignments
  for select
  to authenticated
  using (
    technician_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and exists (
        select 1
        from public.equipment e
        where e.id = technician_assignments.equipment_id
        and (
          e.office_id = private.current_office_id()
          or private.current_role() = 'admin'
        )
      )
    )
  );

drop policy if exists "technician_assignments_insert_supervisor_plus" on public.technician_assignments;
create policy "technician_assignments_insert_supervisor_plus"
  on public.technician_assignments
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = technician_assignments.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  );

drop policy if exists "technician_assignments_update_supervisor_plus" on public.technician_assignments;
create policy "technician_assignments_update_supervisor_plus"
  on public.technician_assignments
  for update
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = technician_assignments.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  )
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = technician_assignments.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  );

drop policy if exists "equipment_blocks_select_own_office" on public.equipment_blocks;
create policy "equipment_blocks_select_own_office"
  on public.equipment_blocks
  for select
  to authenticated
  using (
    private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and exists (
        select 1
        from public.equipment e
        where e.id = equipment_blocks.equipment_id
        and (
          e.office_id = private.current_office_id()
          or private.current_role() = 'admin'
        )
      )
    )
  );

drop policy if exists "equipment_blocks_insert_supervisor_plus" on public.equipment_blocks;
create policy "equipment_blocks_insert_supervisor_plus"
  on public.equipment_blocks
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = equipment_blocks.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  );

drop policy if exists "equipment_blocks_update_supervisor_plus" on public.equipment_blocks;
create policy "equipment_blocks_update_supervisor_plus"
  on public.equipment_blocks
  for update
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = equipment_blocks.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  )
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and exists (
      select 1
      from public.equipment e
      where e.id = equipment_blocks.equipment_id
      and (
        e.office_id = private.current_office_id()
        or private.current_role() in ('superuser', 'admin')
      )
    )
  );

drop policy if exists "justification_requests_select_own_requests" on public.justification_requests;
create policy "justification_requests_select_own_requests"
  on public.justification_requests
  for select
  to authenticated
  using (
    requested_by_profile_id = auth.uid()
    or requested_to_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and exists (
        select 1
        from public.equipment e
        where e.id = justification_requests.equipment_id
        and (
          e.office_id = private.current_office_id()
          or private.current_role() = 'admin'
        )
      )
    )
  );

drop policy if exists "justification_requests_update_supervisor_plus" on public.justification_requests;
create policy "justification_requests_update_supervisor_plus"
  on public.justification_requests
  for update
  to authenticated
  using (
    requested_to_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and exists (
        select 1
        from public.equipment e
        where e.id = justification_requests.equipment_id
        and (
          e.office_id = private.current_office_id()
          or private.current_role() = 'admin'
        )
      )
    )
  )
  with check (
    requested_to_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and exists (
        select 1
        from public.equipment e
        where e.id = justification_requests.equipment_id
        and (
          e.office_id = private.current_office_id()
          or private.current_role() = 'admin'
        )
      )
    )
  );
