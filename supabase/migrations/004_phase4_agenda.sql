-- Phase 4 - Agenda schema
-- Source of truth: SKILL.md Phase 4 requirements
-- Tables: appointments, appointment_reschedules

-- Appointments table (calendar events with technician assignments)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  office_id uuid not null references public.offices(id) on delete restrict,
  technician_profile_id uuid not null references public.profiles(id) on delete restrict,
  equipment_id uuid references public.equipment(id) on delete set null,
  client_name text not null,
  client_phone text,
  client_email text,
  scheduled_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes > 0),
  status text not null check (status in ('scheduled', 'in-progress', 'completed', 'cancelled')) default 'scheduled',
  notes text,
  created_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Appointment reschedules (history of changes with reasons)
create table if not exists public.appointment_reschedules (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  previous_scheduled_at timestamptz not null,
  previous_technician_profile_id uuid not null references public.profiles(id) on delete restrict,
  new_scheduled_at timestamptz not null,
  new_technician_profile_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  rescheduled_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  rescheduled_at timestamptz not null default now()
);

-- Enable RLS
alter table public.appointments enable row level security;
alter table public.appointment_reschedules enable row level security;

-- Create indexes for performance
create index if not exists idx_appointments_office_id on public.appointments(office_id);
create index if not exists idx_appointments_technician_id on public.appointments(technician_profile_id);
create index if not exists idx_appointments_equipment_id on public.appointments(equipment_id);
create index if not exists idx_appointments_scheduled_at on public.appointments(scheduled_at);
create index if not exists idx_appointments_status on public.appointments(status);
create index if not exists idx_appointments_created_by on public.appointments(created_by_profile_id);

create index if not exists idx_appointment_reschedules_appointment on public.appointment_reschedules(appointment_id);
create index if not exists idx_appointment_reschedules_rescheduled_at on public.appointment_reschedules(rescheduled_at);

-- Appointments RLS policies
-- Technicians can see their own appointments
create policy "appointments_select_own_appointments"
  on public.appointments
  for select
  to authenticated
  using (
    technician_profile_id = auth.uid()
    or private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and office_id = private.current_office_id()
    )
  );

-- Supervisors/admins can create appointments in their office
create policy "appointments_insert_supervisor_plus"
  on public.appointments
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      office_id = private.current_office_id()
      or private.current_role() = 'superuser'
    )
    and (
      -- Technician must be in same office or superuser context
      exists (
        select 1
        from public.profiles p
        where p.id = technician_profile_id
        and (p.office_id = office_id or private.current_role() = 'superuser')
        and p.role in ('technician', 'supervisor')
      )
    )
  );

-- Supervisors/admins can update appointments in their office
create policy "appointments_update_supervisor_plus"
  on public.appointments
  for update
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      office_id = private.current_office_id()
      or private.current_role() = 'superuser'
    )
  )
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      office_id = private.current_office_id()
      or private.current_role() = 'superuser'
    )
  );

-- Supervisors/admins can delete appointments in their office
create policy "appointments_delete_supervisor_plus"
  on public.appointments
  for delete
  to authenticated
  using (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      office_id = private.current_office_id()
      or private.current_role() = 'superuser'
    )
  );

-- Appointment reschedules (audit trail - read only to most)
create policy "appointment_reschedules_select_via_appointment"
  on public.appointment_reschedules
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = appointment_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and a.office_id = private.current_office_id()
        )
      )
    )
  );

create policy "appointment_reschedules_insert_supervisor_plus"
  on public.appointment_reschedules
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.appointments a
      where a.id = appointment_id
      and (
        private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and a.office_id = private.current_office_id()
        )
      )
    )
  );
