-- Phase 7: Clients entity
-- Centralizes client data currently scattered as flat strings across
-- appointments.client_name/phone/email and service_orders.client_*
-- Enables: comodato equipment tracking, service history, equipment return workflow

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  email text,
  address text,
  -- Reference to the office that serves this client
  office_id uuid references public.offices(id) on delete restrict,
  -- Contract info
  plan_name text,
  plan_price numeric(10,2),
  payment_day_start smallint,
  payment_day_end smallint,
  cut_day smallint,
  -- Client status
  is_active boolean not null default true,
  notes text,
  created_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Link equipment to clients for comodato tracking
-- An equipment item can be assigned to one active client at a time
alter table public.equipment
  add column if not exists client_id uuid references public.clients(id) on delete set null;

-- Link appointments to clients (optional retroactive link)
alter table public.appointments
  add column if not exists client_id uuid references public.clients(id) on delete set null;

-- Link service orders to clients
alter table public.service_orders
  add column if not exists client_id uuid references public.clients(id) on delete set null;

-- Enable RLS
alter table public.clients enable row level security;

-- Indexes
create index if not exists idx_clients_office_id on public.clients(office_id);
create index if not exists idx_clients_is_active on public.clients(is_active);
create index if not exists idx_equipment_client_id on public.equipment(client_id);
create index if not exists idx_appointments_client_id on public.appointments(client_id);
create index if not exists idx_service_orders_client_id on public.service_orders(client_id);

-- RLS policies
create policy "clients_select_own_office"
  on public.clients
  for select
  to authenticated
  using (
    office_id = private.current_office_id()
    or private.current_role() = 'superuser'
  );

create policy "clients_insert_admin_plus"
  on public.clients
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
    and (
      office_id = private.current_office_id()
      or private.current_role() = 'superuser'
    )
  );

create policy "clients_update_admin_plus"
  on public.clients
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

-- View: equipment currently assigned to each client (comodato summary)
create or replace view public.v_client_comodato as
select
  c.id as client_id,
  c.full_name as client_name,
  c.phone,
  c.email,
  c.office_id,
  o.name as office_name,
  count(e.id) filter (where e.status = 'assigned-client') as active_comodato_count,
  count(e.id) filter (where e.status = 'returned') as returned_count,
  json_agg(
    json_build_object(
      'equipment_id', e.id,
      'product_name', p.name,
      'barcode', e.barcode,
      'serial_number', e.serial_number,
      'status', e.status,
      'assigned_at', e.assigned_at
    )
  ) filter (where e.id is not null) as equipment_list
from public.clients c
left join public.offices o on o.id = c.office_id
left join public.equipment e on e.client_id = c.id and e.is_active = true
left join public.products p on p.id = e.product_id
where c.is_active = true
group by c.id, c.full_name, c.phone, c.email, c.office_id, o.name;
