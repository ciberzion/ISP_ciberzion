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

-- ---------------------------------------------------------------------------
-- Phase 2 extension: expanded equipment lifecycle statuses
-- (merged from former 009_phase2_equipment_status_expansion.sql)
-- ---------------------------------------------------------------------------
alter table public.equipment
  drop constraint if exists equipment_status_check;

alter table public.equipment
  add constraint equipment_status_check
  check (status in (
    'new',
    'in-stock',
    'assigned-technician',
    'assigned-client',
    'returned',
    'used',
    'maintenance',
    'used-maintenance',
    'defective',
    'archived'
  ));

update public.equipment
  set status = 'assigned-technician', updated_at = now()
  where status = 'assigned';

create or replace view public.v_equipment_stock_summary as
select
  e.office_id,
  o.name as office_name,
  o.code as office_code,
  e.product_id,
  p.name as product_name,
  p.sku,
  e.status,
  count(*) as quantity
from public.equipment e
left join public.offices o on o.id = e.office_id
left join public.products p on p.id = e.product_id
where e.is_active = true
group by e.office_id, o.name, o.code, e.product_id, p.name, p.sku, e.status;

create index if not exists idx_equipment_status_client
  on public.equipment(status)
  where status = 'assigned-client';

create index if not exists idx_equipment_status_tech
  on public.equipment(status)
  where status = 'assigned-technician';

-- ---------------------------------------------------------------------------
-- Phase 2 extension: stock threshold alerts per office/product
-- (merged from former 011_phase2_stock_threshold_alerts.sql)
-- ---------------------------------------------------------------------------
create table if not exists public.stock_thresholds (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  min_quantity integer not null check (min_quantity >= 0),
  created_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (office_id, product_id)
);

alter table public.stock_thresholds enable row level security;
create index if not exists idx_stock_thresholds_office on public.stock_thresholds(office_id);
create index if not exists idx_stock_thresholds_product on public.stock_thresholds(product_id);

create policy "stock_thresholds_select_own_office"
  on public.stock_thresholds
  for select
  to authenticated
  using (office_id = private.current_office_id() or private.current_role() = 'superuser');

create policy "stock_thresholds_write_admin_plus"
  on public.stock_thresholds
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

create or replace view public.v_low_stock_alerts as
with stock_counts as (
  select
    e.office_id,
    e.product_id,
    count(*) filter (
      where e.is_active = true and e.status in ('new', 'in-stock', 'used', 'returned')
    ) as available_quantity
  from public.equipment e
  group by e.office_id, e.product_id
)
select
  st.office_id,
  o.name as office_name,
  o.code as office_code,
  st.product_id,
  p.name as product_name,
  p.sku,
  st.min_quantity,
  coalesce(sc.available_quantity, 0) as available_quantity,
  (st.min_quantity - coalesce(sc.available_quantity, 0)) as shortage,
  (coalesce(sc.available_quantity, 0) < st.min_quantity) as is_below_threshold
from public.stock_thresholds st
join public.offices o on o.id = st.office_id
join public.products p on p.id = st.product_id
left join stock_counts sc on sc.office_id = st.office_id and sc.product_id = st.product_id
where coalesce(sc.available_quantity, 0) < st.min_quantity;

-- Grants for dashboard view access
grant select on public.v_equipment_stock_summary to authenticated;
grant select on public.v_low_stock_alerts to authenticated;
