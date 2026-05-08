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

-- ---------------------------------------------------------------------------
-- Phase 3 extension: hard assignment limits and unresolved-item blocking
-- (merged from former 012_phase3_assignment_limits_and_hard_block.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.technician_assignment_limits (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  max_active_assignments integer not null default 5 check (max_active_assignments >= 1),
  created_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (office_id)
);

alter table public.technician_assignment_limits enable row level security;

create policy "assignment_limits_select_own_office"
  on public.technician_assignment_limits
  for select
  to authenticated
  using (office_id = private.current_office_id() or private.current_role() = 'superuser');

create policy "assignment_limits_write_admin_plus"
  on public.technician_assignment_limits
  for all
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (office_id = private.current_office_id() or private.current_role() = 'superuser')
  )
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (office_id = private.current_office_id() or private.current_role() = 'superuser')
  );

create or replace function public.enforce_technician_assignment_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tech_office uuid;
  v_limit integer := 5;
  v_active_count integer := 0;
  v_unresolved_count integer := 0;
begin
  if new.is_active is not true then
    return new;
  end if;

  select p.office_id into v_tech_office
  from public.profiles p
  where p.id = new.technician_profile_id;

  if v_tech_office is not null then
    select tal.max_active_assignments into v_limit
    from public.technician_assignment_limits tal
    where tal.office_id = v_tech_office;
  end if;
  if v_limit is null then v_limit := 5; end if;

  select count(*) into v_active_count
  from public.technician_assignments ta
  where ta.technician_profile_id = new.technician_profile_id
    and ta.is_active = true
    and ta.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_active_count >= v_limit then
    raise exception 'ASSIGNMENT_LIMIT_REACHED: Technician has % active assignments (max %).',
      v_active_count, v_limit;
  end if;

  select count(*) into v_unresolved_count
  from public.technician_assignments ta
  join public.equipment e on e.id = ta.equipment_id
  where ta.technician_profile_id = new.technician_profile_id
    and ta.is_active = true
    and ta.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and e.status not in ('assigned-client', 'used-maintenance');

  if v_unresolved_count > 0 then
    raise exception 'UNRESOLVED_ASSIGNMENTS: Technician has % unresolved assignments. Require justification and status update first.',
      v_unresolved_count;
  end if;

  return new;
end;
$$;

drop trigger if exists technician_assignment_rules_trigger on public.technician_assignments;
create trigger technician_assignment_rules_trigger
  before insert or update of is_active, technician_profile_id, equipment_id on public.technician_assignments
  for each row
  execute function public.enforce_technician_assignment_rules();