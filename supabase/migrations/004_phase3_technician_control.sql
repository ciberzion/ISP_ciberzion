-- Phase 3 - Technician Control schema
-- Source of truth: SKILL.md Phase 3 requirements
-- Tables: technician_assignments, equipment_blocks, justification_requests

-- Technician assignments (controls which technicians can access equipment)
create table if not exists public.technician_assignments (
  id uuid primary key default gen_random_uuid(),
  technician_profile_id uuid not null references public.profiles(id) on delete cascade,
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  assigned_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  is_active boolean not null default true,
  notes text,
  unique(technician_profile_id, equipment_id)
);

-- Equipment blocks (restrictions on technician access)
create table if not exists public.equipment_blocks (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  blocked_profile_id uuid references public.profiles(id) on delete cascade,
  blocked_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  unique(equipment_id, blocked_profile_id)
);

-- Justification requests (flow for requesting access to blocked equipment)
create table if not exists public.justification_requests (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  requested_by_profile_id uuid not null references public.profiles(id) on delete cascade,
  requested_to_profile_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  justification text,
  status text not null check (status in ('pending', 'approved', 'denied')) default 'pending',
  reviewed_by_profile_id uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable RLS
alter table public.technician_assignments enable row level security;
alter table public.equipment_blocks enable row level security;
alter table public.justification_requests enable row level security;

-- Create indexes for performance
create index if not exists idx_technician_assignments_technician on public.technician_assignments(technician_profile_id);
create index if not exists idx_technician_assignments_equipment on public.technician_assignments(equipment_id);
create index if not exists idx_technician_assignments_active on public.technician_assignments(is_active);

create index if not exists idx_equipment_blocks_equipment on public.equipment_blocks(equipment_id);
create index if not exists idx_equipment_blocks_blocked_profile on public.equipment_blocks(blocked_profile_id);
create index if not exists idx_equipment_blocks_active on public.equipment_blocks(is_active);

create index if not exists idx_justification_requests_equipment on public.justification_requests(equipment_id);
create index if not exists idx_justification_requests_requested_by on public.justification_requests(requested_by_profile_id);
create index if not exists idx_justification_requests_requested_to on public.justification_requests(requested_to_profile_id);
create index if not exists idx_justification_requests_status on public.justification_requests(status);

-- Technician assignments RLS policies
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
        and e.office_id = private.current_office_id()
      )
    )
  );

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
        or private.current_role() = 'superuser'
      )
    )
  );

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
        or private.current_role() = 'superuser'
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
        or private.current_role() = 'superuser'
      )
    )
  );

-- Equipment blocks RLS policies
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
        and e.office_id = private.current_office_id()
      )
    )
  );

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
        or private.current_role() = 'superuser'
      )
    )
  );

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
        or private.current_role() = 'superuser'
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
        or private.current_role() = 'superuser'
      )
    )
  );

-- Justification requests RLS policies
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
        and e.office_id = private.current_office_id()
      )
    )
  );

create policy "justification_requests_insert_technicians"
  on public.justification_requests
  for insert
  to authenticated
  with check (
    requested_by_profile_id = auth.uid()
    and private.current_role() = 'technician'
  );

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
        and e.office_id = private.current_office_id()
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
        and e.office_id = private.current_office_id()
      )
    )
  );