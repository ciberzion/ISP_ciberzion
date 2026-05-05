-- Phase 5 - Service Orders schema
-- Source of truth: SKILL.md Phase 5 requirements
-- Tables: service_orders, service_order_signatures

-- Service orders table (linked to appointments)
create table if not exists public.service_orders (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete restrict,
  title text not null,
  description text,
  work_performed text,
  parts_used text,
  labor_hours decimal(5,2),
  total_cost decimal(10,2),
  client_signature_url text,
  technician_signature_url text,
  pdf_url text,
  status text not null check (status in ('draft', 'in-progress', 'completed', 'signed')) default 'draft',
  created_by_profile_id uuid not null references public.profiles(id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Service order signatures (separate table for audit trail)
create table if not exists public.service_order_signatures (
  id uuid primary key default gen_random_uuid(),
  service_order_id uuid not null references public.service_orders(id) on delete cascade,
  signer_type text not null check (signer_type in ('client', 'technician')),
  signature_data text not null, -- Base64 encoded signature image
  signed_by_profile_id uuid references public.profiles(id) on delete set null,
  signed_at timestamptz not null default now(),
  ip_address text,
  user_agent text
);

-- Enable RLS
alter table public.service_orders enable row level security;
alter table public.service_order_signatures enable row level security;

-- Create indexes for performance
create index if not exists idx_service_orders_appointment_id on public.service_orders(appointment_id);
create index if not exists idx_service_orders_status on public.service_orders(status);
create index if not exists idx_service_orders_created_by on public.service_orders(created_by_profile_id);
create index if not exists idx_service_orders_completed_at on public.service_orders(completed_at);

create index if not exists idx_service_order_signatures_service_order on public.service_order_signatures(service_order_id);
create index if not exists idx_service_order_signatures_signer_type on public.service_order_signatures(signer_type);

-- Service orders RLS policies
create policy "service_orders_select_own_office"
  on public.service_orders
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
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

create policy "service_orders_insert_technician_plus"
  on public.service_orders
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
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

create policy "service_orders_update_technician_plus"
  on public.service_orders
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
      and (
        a.technician_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and a.office_id = private.current_office_id()
        )
      )
    )
  )
  with check (
    exists (
      select 1
      from public.appointments a
      where a.id = service_orders.appointment_id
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

-- Service order signatures RLS policies
create policy "service_order_signatures_select_via_service_order"
  on public.service_order_signatures
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.service_orders so
      join public.appointments a on a.id = so.appointment_id
      where so.id = service_order_signatures.service_order_id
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

create policy "service_order_signatures_insert_authenticated"
  on public.service_order_signatures
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.service_orders so
      join public.appointments a on a.id = so.appointment_id
      where so.id = service_order_signatures.service_order_id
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

-- Function to auto-update appointment status when service order is completed
create or replace function public.handle_service_order_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- When service order status changes to 'completed' or 'signed', update appointment status
  if (new.status in ('completed', 'signed') and old.status != new.status) then
    update public.appointments
    set status = 'completed', updated_at = now()
    where id = new.appointment_id;
  end if;

  return new;
end;
$$;

-- Create trigger for auto-updating appointment status
drop trigger if exists service_order_completion_trigger on public.service_orders;
create trigger service_order_completion_trigger
  after update on public.service_orders
  for each row
  execute function public.handle_service_order_completion();

-- ---------------------------------------------------------------------------
-- Phase 5 extension: storage bucket/policies for service order files
-- (merged from former 006_phase5_service_orders_storage.sql)
-- ---------------------------------------------------------------------------
create extension if not exists "uuid-ossp";

insert into storage.buckets (id, name, public)
values ('service-orders', 'service-orders', true)
on conflict (id) do nothing;

drop policy if exists "service_orders_storage_select" on storage.objects;
create policy "service_orders_storage_select"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'service-orders');

drop policy if exists "service_orders_storage_insert" on storage.objects;
create policy "service_orders_storage_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'service-orders'
    and exists (
      select 1
      from public.service_orders so
      where so.id = ((regexp_match(name, '^service-orders/([^/]+)/'))[1])::uuid
      and (
        so.created_by_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and exists (
            select 1
            from public.appointments a
            where a.id = so.appointment_id
            and a.office_id = private.current_office_id()
          )
        )
      )
    )
  );

drop policy if exists "service_orders_storage_update" on storage.objects;
create policy "service_orders_storage_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'service-orders'
    and exists (
      select 1
      from public.service_orders so
      where so.id = ((regexp_match(name, '^service-orders/([^/]+)/'))[1])::uuid
      and (
        so.created_by_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and exists (
            select 1
            from public.appointments a
            where a.id = so.appointment_id
            and a.office_id = private.current_office_id()
          )
        )
      )
    )
  )
  with check (
    bucket_id = 'service-orders'
    and exists (
      select 1
      from public.service_orders so
      where so.id = ((regexp_match(name, '^service-orders/([^/]+)/'))[1])::uuid
      and (
        so.created_by_profile_id = auth.uid()
        or private.current_role() = 'superuser'
        or (
          private.current_role() in ('admin', 'supervisor')
          and exists (
            select 1
            from public.appointments a
            where a.id = so.appointment_id
            and a.office_id = private.current_office_id()
          )
        )
      )
    )
  );

drop policy if exists "service_orders_storage_delete" on storage.objects;
create policy "service_orders_storage_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'service-orders'
    and private.current_role() in ('superuser', 'admin', 'supervisor')
  );

-- ---------------------------------------------------------------------------
-- Phase 5 extension: ISP-specific service order fields
-- (merged from former 008_phase5_isp_service_order_fields.sql)
-- ---------------------------------------------------------------------------
create sequence if not exists public.service_order_folio_seq start 1 increment 1;

alter table public.service_orders
  add column if not exists folio text unique,
  add column if not exists service_type text check (service_type in ('instalacion_fibra', 'mantenimiento', 'retiro', 'cambio_equipo', 'otro')),
  add column if not exists contract_type text check (contract_type in ('comodato', 'venta', 'otro')),
  add column if not exists installation_date date;

alter table public.service_orders
  add column if not exists client_address text,
  add column if not exists client_email text;

alter table public.service_orders
  add column if not exists plan_name text,
  add column if not exists plan_price numeric(10,2),
  add column if not exists payment_day_start smallint check (payment_day_start between 1 and 31),
  add column if not exists payment_day_end smallint check (payment_day_end between 1 and 31),
  add column if not exists cut_day smallint check (cut_day between 1 and 31),
  add column if not exists suspension_day smallint check (suspension_day between 1 and 31),
  add column if not exists suspension_time text;

alter table public.service_orders
  add column if not exists payment_installation numeric(10,2) not null default 0,
  add column if not exists payment_monthly numeric(10,2) not null default 0,
  add column if not exists payment_insurance numeric(10,2) not null default 0,
  add column if not exists payment_other_concept text,
  add column if not exists payment_total numeric(10,2) not null default 0;

alter table public.service_orders
  add column if not exists ip_address text,
  add column if not exists replaced_equipment text,
  add column if not exists onu_model text,
  add column if not exists onu_serial text,
  add column if not exists onu_mac text,
  add column if not exists signal_strength numeric(6,2),
  add column if not exists cable_drop_meters int,
  add column if not exists connectors_count smallint,
  add column if not exists ssid_main text,
  add column if not exists ssid_guest text,
  add column if not exists wifi_password text,
  add column if not exists nap_box text,
  add column if not exists fiber_port text;

alter table public.service_orders
  add column if not exists auth_data_sharing boolean not null default false,
  add column if not exists auth_promotions boolean not null default false,
  add column if not exists auth_invoice boolean not null default false,
  add column if not exists auth_rights_letter boolean not null default false,
  add column if not exists auth_contract boolean not null default false,
  add column if not exists authorized_email text;

create or replace function public.assign_service_order_folio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.folio is null then
    new.folio := 'OS-' || lpad(nextval('public.service_order_folio_seq')::text, 6, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists service_order_folio_trigger on public.service_orders;
create trigger service_order_folio_trigger
  before insert on public.service_orders
  for each row
  execute function public.assign_service_order_folio();

create index if not exists idx_service_orders_folio on public.service_orders(folio);
create index if not exists idx_service_orders_service_type on public.service_orders(service_type);
