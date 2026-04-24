-- Phase 2 - Inventory Core schema
-- Source of truth: SKILL.md Phase 2 requirements
-- Tables: products, equipment, equipment_movements

-- Products table (superuser-managed catalog)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  sku text unique not null,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Equipment table (tracked items per office)
create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  office_id uuid references public.offices(id) on delete restrict,
  barcode text unique,
  serial_number text,
  status text not null check (status in ('in-stock', 'assigned', 'maintenance', 'archived')),
  assigned_to_profile_id uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Equipment movements log (audit trail)
create table if not exists public.equipment_movements (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id) on delete restrict,
  from_status text not null,
  to_status text not null,
  from_profile_id uuid references public.profiles(id) on delete set null,
  to_profile_id uuid references public.profiles(id) on delete set null,
  notes text,
  moved_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  moved_at timestamptz not null default now()
);

-- Enable RLS
alter table public.products enable row level security;
alter table public.equipment enable row level security;
alter table public.equipment_movements enable row level security;

-- Create indexes for performance
create index if not exists idx_equipment_product_id on public.equipment(product_id);
create index if not exists idx_equipment_office_id on public.equipment(office_id);
create index if not exists idx_equipment_status on public.equipment(status);
create index if not exists idx_equipment_assigned_to on public.equipment(assigned_to_profile_id);
create index if not exists idx_equipment_movements_equipment on public.equipment_movements(equipment_id);
create index if not exists idx_equipment_movements_moved_at on public.equipment_movements(moved_at);

-- Products RLS policies
create policy "products_select_authenticated"
  on public.products
  for select
  to authenticated
  using (is_active = true or private.current_role() = 'superuser');

create policy "products_write_superuser"
  on public.products
  for all
  to authenticated
  using (private.current_role() = 'superuser')
  with check (private.current_role() = 'superuser');

-- Equipment RLS policies
create policy "equipment_select_own_office"
  on public.equipment
  for select
  to authenticated
  using (
    office_id is null
    or office_id = private.current_office_id()
    or private.current_role() = 'superuser'
  );

create policy "equipment_insert_admin_supervisor"
  on public.equipment
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
  );

create policy "equipment_update_own_office"
  on public.equipment
  for update
  to authenticated
  using (
    private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and office_id = private.current_office_id()
    )
  )
  with check (
    private.current_role() = 'superuser'
    or (
      private.current_role() in ('admin', 'supervisor')
      and office_id = private.current_office_id()
    )
  );

-- Equipment movements RLS policies (audit log - read-only for most)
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
        or private.current_role() = 'superuser'
      )
    )
  );

create policy "equipment_movements_insert_admin_supervisor"
  on public.equipment_movements
  for insert
  to authenticated
  with check (
    private.current_role() in ('superuser', 'admin', 'supervisor')
  );
