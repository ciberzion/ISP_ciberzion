-- Bulk import template for:
-- - docs/InventarioCiberZionMovimientos.xlsx
-- - docs/AgendaDiaria.xlsx
-- - docs/Ordenseservicio1.xlsx
--
-- HOW TO USE
-- 1) Save each Excel sheet as CSV UTF-8.
-- 2) In Supabase Table Editor, import each CSV into its staging table below.
-- 3) Run this script in SQL Editor (project owner context).
-- 4) Validate with the checks at the end.
--
-- IMPORTANT
-- - This template assumes offices/profiles already exist.
-- - Update mapping values in stg_office_map and stg_profile_map.
-- - Keep staging tables for audit/troubleshooting; drop later if desired.

begin;

-- ---------------------------------------------------------------------------
-- 0) Staging tables (raw load, all text)
-- ---------------------------------------------------------------------------
create table if not exists public.stg_inventory_movements (
  source_row_id bigserial primary key,
  office_code text,
  product_name text,
  sku text,
  barcode text,
  serial_number text,
  from_status text,
  to_status text,
  from_profile_email text,
  to_profile_email text,
  moved_by_email text,
  moved_at text,
  notes text
);

-- Spanish raw headers from InventarioCiberZionMovimientos.xlsx
-- Import your CSV directly here when headers are:
-- FechaHoraMovimiento, Oficina, EntregadoA, Movimiento, Modelo, SKU, MAC,
-- EstadoProducto, Cantidad, DestinoObs, RegistradoPor, RegistroAuto
create table if not exists public.stg_inventory_movimientos_es (
  source_row_id bigserial primary key,
  "FechaHoraMovimiento" text,
  "Oficina" text,
  "EntregadoA" text,
  "Movimiento" text,
  "Modelo" text,
  "SKU" text,
  "MAC" text,
  "EstadoProducto" text,
  "Cantidad" text,
  "DestinoObs" text,
  "RegistradoPor" text,
  "RegistroAuto" text
);

create table if not exists public.stg_agenda (
  source_row_id bigserial primary key,
  office_code text,
  title text,
  description text,
  technician_email text,
  client_name text,
  client_phone text,
  client_email text,
  scheduled_at text,
  duration_minutes text,
  status text,
  notes text
);

-- Generic raw agenda CSV adapter (for broken headers like "", "_1", "_2", etc.)
-- Import messy AgendaDiaria CSV here, then map to stg_agenda below.
-- Configure mapping in the adapter query (default assumes):
-- col1=office_code, col2=title, col3=description, col4=technician_email,
-- col5=client_name, col6=client_phone, col7=client_email,
-- col8=scheduled_at, col9=duration_minutes, col10=status, col11=notes
create table if not exists public.stg_agenda_raw_generic (
  source_row_id bigserial primary key,
  col1 text,
  col2 text,
  col3 text,
  col4 text,
  col5 text,
  col6 text,
  col7 text,
  col8 text,
  col9 text,
  col10 text,
  col11 text,
  col12 text,
  col13 text,
  col14 text,
  col15 text,
  col16 text,
  col17 text,
  col18 text,
  col19 text,
  col20 text
);

-- Spanish raw headers from AgendaDiaria.csv (wide format)
-- Import directly when CSV headers are:
-- ESTADO DE LA CITA, [blank column], "#", "Día", "Asignado A", "Actividad",
-- "Descripción (Nombre)", "Hora", "Ubicación", "Seguro Equipos",
-- "Fecha reemplazo de equipos", "Plan", "IP Actual", "AP Actual",
-- "Total a cobrar", "DESCRIPCIÓN", "COORDENADAS"
create table if not exists public.stg_agenda_raw_es (
  source_row_id bigserial primary key,
  "ESTADO DE LA CITA" text,
  blank_col text,
  "#" text,
  "Día" text,
  "Asignado A" text,
  "Actividad" text,
  "Descripción (Nombre)" text,
  "Hora" text,
  "Ubicación" text,
  "Seguro Equipos" text,
  "Fecha reemplazo de equipos" text,
  "Plan" text,
  "IP Actual" text,
  "AP Actual" text,
  "Total a cobrar" text,
  "DESCRIPCIÓN" text,
  "COORDENADAS" text
);

create table if not exists public.stg_service_orders (
  source_row_id bigserial primary key,
  appointment_external_key text,
  appointment_title text,
  office_code text,
  technician_email text,
  client_name text,
  client_email text,
  client_phone text,
  client_address text,
  service_type text,
  contract_type text,
  installation_date text,
  plan_name text,
  plan_price text,
  payment_day_start text,
  payment_day_end text,
  cut_day text,
  suspension_day text,
  suspension_time text,
  payment_installation text,
  payment_monthly text,
  payment_insurance text,
  payment_other_concept text,
  payment_total text,
  ip_address text,
  replaced_equipment text,
  onu_model text,
  onu_serial text,
  onu_mac text,
  signal_strength text,
  cable_drop_meters text,
  connectors_count text,
  ssid_main text,
  ssid_guest text,
  wifi_password text,
  nap_box text,
  fiber_port text,
  auth_data_sharing text,
  auth_promotions text,
  auth_invoice text,
  auth_rights_letter text,
  auth_contract text,
  authorized_email text,
  status text,
  work_performed text,
  parts_used text,
  labor_hours text,
  total_cost text,
  notes text
);

-- Generic raw service order CSV adapter (2-column format)
-- Supported headers: Concepto, Valor
-- Use this when Ordenseservicio1.xlsx exports as key/value rows.
create table if not exists public.stg_service_orders_raw_kv (
  source_row_id bigserial primary key,
  "Concepto" text,
  "Valor" text
);

-- Optional mapping helpers if CSV values don't match your DB keys.
create table if not exists public.stg_office_map (
  source_office_code text primary key,
  target_office_id uuid not null references public.offices(id)
);

create table if not exists public.stg_profile_map (
  source_email text primary key,
  target_profile_id uuid not null references public.profiles(id)
);

-- ---------------------------------------------------------------------------
-- 1) Normalization helpers
-- ---------------------------------------------------------------------------
create or replace function public.norm_equipment_status(v text)
returns text
language sql
immutable
as $$
  select case lower(trim(coalesce(v, '')))
    when 'new' then 'new'
    when 'nuevo' then 'new'
    when 'in-stock' then 'in-stock'
    when 'en bodega' then 'in-stock'
    when 'bodega' then 'in-stock'
    when 'assigned-technician' then 'assigned-technician'
    when 'asignado tecnico' then 'assigned-technician'
    when 'asignado a tecnico' then 'assigned-technician'
    when 'assigned-client' then 'assigned-client'
    when 'asignado cliente' then 'assigned-client'
    when 'asignado a cliente' then 'assigned-client'
    when 'returned' then 'returned'
    when 'devuelto' then 'returned'
    when 'used' then 'used'
    when 'usado' then 'used'
    when 'maintenance' then 'maintenance'
    when 'mantenimiento' then 'maintenance'
    when 'used-maintenance' then 'used-maintenance'
    when 'usado en mantenimiento' then 'used-maintenance'
    when 'defective' then 'defective'
    when 'inservible' then 'defective'
    when 'archived' then 'archived'
    when 'archivado' then 'archived'
    else null
  end
$$;

create or replace function public.norm_appointment_status(v text)
returns text
language sql
immutable
as $$
  select case lower(trim(coalesce(v, '')))
    when 'scheduled' then 'scheduled'
    when 'programada' then 'scheduled'
    when 'in-progress' then 'in-progress'
    when 'en progreso' then 'in-progress'
    when 'completed' then 'completed'
    when 'completada' then 'completed'
    when 'cancelled' then 'cancelled'
    when 'cancelada' then 'cancelled'
    else 'scheduled'
  end
$$;

create or replace function public.parse_bool(v text)
returns boolean
language sql
immutable
as $$
  select case lower(trim(coalesce(v, '')))
    when '1' then true
    when 'true' then true
    when 'yes' then true
    when 'si' then true
    when 'sí' then true
    when 'x' then true
    else false
  end
$$;

-- ---------------------------------------------------------------------------
-- 1b) Spanish raw → normalized staging adapter
-- ---------------------------------------------------------------------------
-- IMPORTANT:
-- - To avoid duplicate/mismatched agenda rows across multiple raw formats,
--   this script enforces priority:
--   1) stg_agenda_raw_es (preferred)
--   2) stg_agenda_raw_generic (fallback only when raw_es is empty)
-- - It clears stg_agenda before loading from raw adapters.
truncate table public.stg_agenda;

insert into public.stg_inventory_movements (
  office_code,
  product_name,
  sku,
  barcode,
  serial_number,
  from_status,
  to_status,
  from_profile_email,
  to_profile_email,
  moved_by_email,
  moved_at,
  notes
)
select
  nullif(trim(es."Oficina"), '') as office_code,
  nullif(trim(es."Modelo"), '') as product_name,
  nullif(trim(es."SKU"), '') as sku,
  nullif(trim(es."MAC"), '') as barcode,
  nullif(trim(es."MAC"), '') as serial_number,
  null as from_status,
  nullif(trim(es."EstadoProducto"), '') as to_status,
  null as from_profile_email,
  nullif(trim(es."EntregadoA"), '') as to_profile_email,
  nullif(trim(es."RegistradoPor"), '') as moved_by_email,
  nullif(trim(es."FechaHoraMovimiento"), '') as moved_at,
  nullif(
    concat_ws(' | ',
      nullif(trim(es."Movimiento"), ''),
      nullif(trim(es."DestinoObs"), ''),
      case
        when nullif(trim(es."Cantidad"), '') is not null then 'Cantidad=' || trim(es."Cantidad")
        else null
      end,
      case
        when lower(trim(coalesce(es."RegistroAuto", ''))) in ('1', 'true', 'yes', 'si', 'sí', 'x')
          then 'RegistroAuto=true'
        when nullif(trim(es."RegistroAuto"), '') is not null
          then 'RegistroAuto=' || trim(es."RegistroAuto")
        else null
      end
    ),
    ''
  ) as notes
from public.stg_inventory_movimientos_es es
where not exists (
  select 1
  from public.stg_inventory_movements m
  where coalesce(m.sku, '') = coalesce(nullif(trim(es."SKU"), ''), '')
    and coalesce(m.barcode, '') = coalesce(nullif(trim(es."MAC"), ''), '')
    and coalesce(m.moved_at, '') = coalesce(nullif(trim(es."FechaHoraMovimiento"), ''), '')
    and coalesce(m.office_code, '') = coalesce(nullif(trim(es."Oficina"), ''), '')
);

-- Generic raw agenda → normalized staging adapter
insert into public.stg_agenda (
  office_code,
  title,
  description,
  technician_email,
  client_name,
  client_phone,
  client_email,
  scheduled_at,
  duration_minutes,
  status,
  notes
)
select
  nullif(trim(r.col1), '') as office_code,
  nullif(trim(r.col2), '') as title,
  nullif(trim(r.col3), '') as description,
  nullif(trim(r.col4), '') as technician_email,
  nullif(trim(r.col5), '') as client_name,
  nullif(trim(r.col6), '') as client_phone,
  nullif(trim(r.col7), '') as client_email,
  nullif(trim(r.col8), '') as scheduled_at,
  nullif(trim(r.col9), '') as duration_minutes,
  nullif(trim(r.col10), '') as status,
  nullif(trim(r.col11), '') as notes
from public.stg_agenda_raw_generic r
where not exists (select 1 from public.stg_agenda_raw_es limit 1)
  and exists (select 1 from public.stg_agenda_raw_generic limit 1)
  and coalesce(trim(r.col2), '') <> ''
  and lower(trim(r.col2)) not in ('title', 'titulo', 'título')
  and not exists (
    select 1
    from public.stg_agenda a
    where coalesce(a.office_code, '') = coalesce(nullif(trim(r.col1), ''), '')
      and coalesce(a.title, '') = coalesce(nullif(trim(r.col2), ''), '')
      and coalesce(a.client_name, '') = coalesce(nullif(trim(r.col5), ''), '')
      and coalesce(a.scheduled_at, '') = coalesce(nullif(trim(r.col8), ''), '')
  );
 
-- Spanish agenda raw (wide format) → normalized staging adapter
insert into public.stg_agenda (
  office_code,
  title,
  description,
  technician_email,
  client_name,
  client_phone,
  client_email,
  scheduled_at,
  duration_minutes,
  status,
  notes
)
select
  nullif(trim(es."Ubicación"), '') as office_code,
  coalesce(nullif(trim(es."Actividad"), ''), 'Cita importada') as title,
  nullif(trim(es."DESCRIPCIÓN"), '') as description,
  nullif(trim(es."Asignado A"), '') as technician_email,
  coalesce(
    nullif(trim(es."Descripción (Nombre)"), ''),
    nullif(trim(es."#"), ''),
    'Cliente sin nombre'
  ) as client_name,
  null as client_phone,
  null as client_email,
  case
    when nullif(trim(es."Día"), '') is not null and nullif(trim(es."Hora"), '') is not null
      then trim(es."Día") || ' ' || trim(es."Hora")
    when nullif(trim(es."Día"), '') is not null
      then trim(es."Día")
    else null
  end as scheduled_at,
  '60' as duration_minutes,
  nullif(trim(es."ESTADO DE LA CITA"), '') as status,
  nullif(
    concat_ws(' | ',
      nullif(trim(es."DESCRIPCIÓN"), ''),
      case when nullif(trim(es."Plan"), '') is not null then 'Plan=' || trim(es."Plan") else null end,
      case when nullif(trim(es."IP Actual"), '') is not null then 'IP=' || trim(es."IP Actual") else null end,
      case when nullif(trim(es."AP Actual"), '') is not null then 'AP=' || trim(es."AP Actual") else null end,
      case when nullif(trim(es."Total a cobrar"), '') is not null then 'Cobro=' || trim(es."Total a cobrar") else null end,
      case when nullif(trim(es."Seguro Equipos"), '') is not null then 'Seguro=' || trim(es."Seguro Equipos") else null end,
      case when nullif(trim(es."Fecha reemplazo de equipos"), '') is not null then 'Reemplazo=' || trim(es."Fecha reemplazo de equipos") else null end,
      case when nullif(trim(es."COORDENADAS"), '') is not null then 'Coords=' || trim(es."COORDENADAS") else null end
    ),
    ''
  ) as notes
from public.stg_agenda_raw_es es
where exists (select 1 from public.stg_agenda_raw_es limit 1)
  and coalesce(trim(es."Actividad"), '') <> ''
  and lower(trim(coalesce(es."Actividad", ''))) not in ('actividad', 'activity')
  and not exists (
    select 1
    from public.stg_agenda a
    where coalesce(a.title, '') = coalesce(nullif(trim(es."Actividad"), ''), '')
      and coalesce(a.client_name, '') = coalesce(
        nullif(trim(es."Descripción (Nombre)"), ''),
        nullif(trim(es."#"), ''),
        'Cliente sin nombre'
      )
      and coalesce(a.scheduled_at, '') = coalesce(
        case
          when nullif(trim(es."Día"), '') is not null and nullif(trim(es."Hora"), '') is not null
            then trim(es."Día") || ' ' || trim(es."Hora")
          when nullif(trim(es."Día"), '') is not null
            then trim(es."Día")
          else null
        end,
        ''
      )
  );

-- Generic raw service order key/value → normalized staging adapter
-- This creates ONE stg_service_orders row from the current raw_kv dataset.
-- If you need multiple orders, clear stg_service_orders_raw_kv and import each order separately.
insert into public.stg_service_orders (
  appointment_external_key,
  appointment_title,
  office_code,
  technician_email,
  client_name,
  client_email,
  client_phone,
  client_address,
  service_type,
  contract_type,
  installation_date,
  plan_name,
  plan_price,
  payment_day_start,
  payment_day_end,
  cut_day,
  suspension_day,
  suspension_time,
  payment_installation,
  payment_monthly,
  payment_insurance,
  payment_other_concept,
  payment_total,
  ip_address,
  replaced_equipment,
  onu_model,
  onu_serial,
  onu_mac,
  signal_strength,
  cable_drop_meters,
  connectors_count,
  ssid_main,
  ssid_guest,
  wifi_password,
  nap_box,
  fiber_port,
  auth_data_sharing,
  auth_promotions,
  auth_invoice,
  auth_rights_letter,
  auth_contract,
  authorized_email,
  status,
  work_performed,
  parts_used,
  labor_hours,
  total_cost,
  notes
)
select
  null as appointment_external_key,
  max(case when lower(trim("Concepto")) in ('titulo', 'título', 'appointment_title', 'titulo orden') then trim("Valor") end) as appointment_title,
  max(case when lower(trim("Concepto")) in ('oficina', 'office', 'office_code') then trim("Valor") end) as office_code,
  max(case when lower(trim("Concepto")) in ('tecnico', 'técnico', 'technician_email', 'correo tecnico', 'correo técnico') then trim("Valor") end) as technician_email,
  max(case when lower(trim("Concepto")) in ('cliente', 'client_name', 'nombre cliente') then trim("Valor") end) as client_name,
  max(case when lower(trim("Concepto")) in ('correo cliente', 'email cliente', 'client_email') then trim("Valor") end) as client_email,
  max(case when lower(trim("Concepto")) in ('telefono cliente', 'teléfono cliente', 'client_phone') then trim("Valor") end) as client_phone,
  max(case when lower(trim("Concepto")) in ('direccion cliente', 'dirección cliente', 'client_address') then trim("Valor") end) as client_address,
  max(case when lower(trim("Concepto")) in ('tipo servicio', 'service_type') then trim("Valor") end) as service_type,
  max(case when lower(trim("Concepto")) in ('tipo contrato', 'contract_type') then trim("Valor") end) as contract_type,
  max(case when lower(trim("Concepto")) in ('fecha instalacion', 'fecha instalación', 'installation_date') then trim("Valor") end) as installation_date,
  max(case when lower(trim("Concepto")) in ('plan', 'plan_name') then trim("Valor") end) as plan_name,
  max(case when lower(trim("Concepto")) in ('precio plan', 'plan_price') then trim("Valor") end) as plan_price,
  max(case when lower(trim("Concepto")) in ('dia pago inicio', 'día pago inicio', 'payment_day_start') then trim("Valor") end) as payment_day_start,
  max(case when lower(trim("Concepto")) in ('dia pago fin', 'día pago fin', 'payment_day_end') then trim("Valor") end) as payment_day_end,
  max(case when lower(trim("Concepto")) in ('dia corte', 'día corte', 'cut_day') then trim("Valor") end) as cut_day,
  max(case when lower(trim("Concepto")) in ('dia suspension', 'día suspensión', 'suspension_day') then trim("Valor") end) as suspension_day,
  max(case when lower(trim("Concepto")) in ('hora suspension', 'hora suspensión', 'suspension_time') then trim("Valor") end) as suspension_time,
  max(case when lower(trim("Concepto")) in ('pago instalacion', 'pago instalación', 'payment_installation') then trim("Valor") end) as payment_installation,
  max(case when lower(trim("Concepto")) in ('pago mensual', 'payment_monthly') then trim("Valor") end) as payment_monthly,
  max(case when lower(trim("Concepto")) in ('pago seguro', 'payment_insurance') then trim("Valor") end) as payment_insurance,
  max(case when lower(trim("Concepto")) in ('otro concepto', 'payment_other_concept') then trim("Valor") end) as payment_other_concept,
  max(case when lower(trim("Concepto")) in ('pago total', 'payment_total') then trim("Valor") end) as payment_total,
  max(case when lower(trim("Concepto")) in ('ip', 'ip_address') then trim("Valor") end) as ip_address,
  max(case when lower(trim("Concepto")) in ('equipo reemplazado', 'replaced_equipment') then trim("Valor") end) as replaced_equipment,
  max(case when lower(trim("Concepto")) in ('modelo onu', 'onu_model') then trim("Valor") end) as onu_model,
  max(case when lower(trim("Concepto")) in ('serie onu', 'onu_serial') then trim("Valor") end) as onu_serial,
  max(case when lower(trim("Concepto")) in ('mac onu', 'onu_mac') then trim("Valor") end) as onu_mac,
  max(case when lower(trim("Concepto")) in ('potencia', 'signal_strength') then trim("Valor") end) as signal_strength,
  max(case when lower(trim("Concepto")) in ('metros drop', 'cable_drop_meters') then trim("Valor") end) as cable_drop_meters,
  max(case when lower(trim("Concepto")) in ('conectores', 'connectors_count') then trim("Valor") end) as connectors_count,
  max(case when lower(trim("Concepto")) in ('ssid principal', 'ssid_main') then trim("Valor") end) as ssid_main,
  max(case when lower(trim("Concepto")) in ('ssid invitado', 'ssid_guest') then trim("Valor") end) as ssid_guest,
  max(case when lower(trim("Concepto")) in ('password wifi', 'wifi_password') then trim("Valor") end) as wifi_password,
  max(case when lower(trim("Concepto")) in ('nap box', 'nap_box') then trim("Valor") end) as nap_box,
  max(case when lower(trim("Concepto")) in ('puerto fibra', 'fiber_port') then trim("Valor") end) as fiber_port,
  max(case when lower(trim("Concepto")) in ('autoriza datos', 'auth_data_sharing') then trim("Valor") end) as auth_data_sharing,
  max(case when lower(trim("Concepto")) in ('autoriza promociones', 'auth_promotions') then trim("Valor") end) as auth_promotions,
  max(case when lower(trim("Concepto")) in ('autoriza factura', 'auth_invoice') then trim("Valor") end) as auth_invoice,
  max(case when lower(trim("Concepto")) in ('autoriza carta derechos', 'auth_rights_letter') then trim("Valor") end) as auth_rights_letter,
  max(case when lower(trim("Concepto")) in ('autoriza contrato', 'auth_contract') then trim("Valor") end) as auth_contract,
  max(case when lower(trim("Concepto")) in ('correo autorizado', 'authorized_email') then trim("Valor") end) as authorized_email,
  max(case when lower(trim("Concepto")) in ('estatus', 'status') then trim("Valor") end) as status,
  max(case when lower(trim("Concepto")) in ('trabajo realizado', 'work_performed') then trim("Valor") end) as work_performed,
  max(case when lower(trim("Concepto")) in ('material usado', 'parts_used') then trim("Valor") end) as parts_used,
  max(case when lower(trim("Concepto")) in ('horas mano de obra', 'labor_hours') then trim("Valor") end) as labor_hours,
  max(case when lower(trim("Concepto")) in ('costo total', 'total_cost') then trim("Valor") end) as total_cost,
  max(case when lower(trim("Concepto")) in ('observaciones', 'notes') then trim("Valor") end) as notes
from public.stg_service_orders_raw_kv
where coalesce(trim("Concepto"), '') <> ''
  and not exists (
    select 1
    from public.stg_service_orders s
    where coalesce(s.appointment_title, '') = coalesce((
      select max(case when lower(trim(k."Concepto")) in ('titulo', 'título', 'appointment_title', 'titulo orden') then trim(k."Valor") end)
      from public.stg_service_orders_raw_kv k
    ), '')
      and coalesce(s.client_name, '') = coalesce((
      select max(case when lower(trim(k."Concepto")) in ('cliente', 'client_name', 'nombre cliente') then trim(k."Valor") end)
      from public.stg_service_orders_raw_kv k
    ), '')
  );

-- ---------------------------------------------------------------------------
-- 2) Products
-- ---------------------------------------------------------------------------
with dedup_products as (
  select distinct on (trim(sim.sku))
    trim(sim.product_name) as name,
    trim(sim.sku) as sku
  from public.stg_inventory_movements sim
  where coalesce(trim(sim.product_name), '') <> ''
    and coalesce(trim(sim.sku), '') <> ''
  order by trim(sim.sku), sim.source_row_id desc
)
insert into public.products (name, description, sku, created_by)
select
  dp.name,
  null as description,
  dp.sku,
  (
    select p.id
    from public.profiles p
    where p.role = 'superuser'
    limit 1
  ) as created_by
from dedup_products dp
on conflict (sku) do update
set
  name = excluded.name,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- 3) Equipment
-- ---------------------------------------------------------------------------
with dedup_equipment as (
  select distinct on (nullif(trim(sim.barcode), ''))
    pr.id as product_id,
    coalesce(om.target_office_id, o.id) as office_id,
    nullif(trim(sim.barcode), '') as barcode,
    nullif(trim(sim.serial_number), '') as serial_number,
    coalesce(public.norm_equipment_status(sim.to_status), 'in-stock') as status,
    pm_to.target_profile_id as assigned_to_profile_id,
    case
      when sim.moved_at ~ '^\d{4}-\d{2}-\d{2}' then sim.moved_at::timestamptz
      else null
    end as assigned_at
  from public.stg_inventory_movements sim
  join public.products pr on pr.sku = trim(sim.sku)
  left join public.offices o on o.code = trim(sim.office_code)
  left join public.stg_office_map om on om.source_office_code = trim(sim.office_code)
  left join public.stg_profile_map pm_to on lower(pm_to.source_email) = lower(trim(sim.to_profile_email))
  where coalesce(trim(sim.sku), '') <> ''
    and coalesce(trim(sim.barcode), '') <> ''
  order by nullif(trim(sim.barcode), ''), sim.source_row_id desc
)
insert into public.equipment (
  product_id,
  office_id,
  barcode,
  serial_number,
  status,
  assigned_to_profile_id,
  assigned_at,
  is_active
)
select
  de.product_id,
  de.office_id,
  de.barcode,
  de.serial_number,
  de.status,
  de.assigned_to_profile_id,
  de.assigned_at,
  true
from dedup_equipment de
on conflict (barcode) do update
set
  product_id = excluded.product_id,
  office_id = excluded.office_id,
  serial_number = excluded.serial_number,
  status = excluded.status,
  assigned_to_profile_id = excluded.assigned_to_profile_id,
  assigned_at = excluded.assigned_at,
  updated_at = now();

-- ---------------------------------------------------------------------------
-- 4) Equipment movements (source of truth history)
-- ---------------------------------------------------------------------------
insert into public.equipment_movements (
  equipment_id,
  from_status,
  to_status,
  from_profile_id,
  to_profile_id,
  notes,
  moved_by_profile_id,
  moved_at
)
select
  e.id as equipment_id,
  coalesce(public.norm_equipment_status(sim.from_status), e.status) as from_status,
  coalesce(public.norm_equipment_status(sim.to_status), e.status) as to_status,
  pm_from.target_profile_id as from_profile_id,
  pm_to.target_profile_id as to_profile_id,
  nullif(trim(sim.notes), '') as notes,
  coalesce(
    pm_moved.target_profile_id,
    (
      select p.id from public.profiles p where p.role = 'superuser' limit 1
    )
  ) as moved_by_profile_id,
  case
    when sim.moved_at ~ '^\d{4}-\d{2}-\d{2}' then sim.moved_at::timestamptz
    else now()
  end as moved_at
from public.stg_inventory_movements sim
join public.equipment e on e.barcode = trim(sim.barcode)
left join public.stg_profile_map pm_from on lower(pm_from.source_email) = lower(trim(sim.from_profile_email))
left join public.stg_profile_map pm_to on lower(pm_to.source_email) = lower(trim(sim.to_profile_email))
left join public.stg_profile_map pm_moved on lower(pm_moved.source_email) = lower(trim(sim.moved_by_email));

-- ---------------------------------------------------------------------------
-- 5) Appointments
-- ---------------------------------------------------------------------------
with default_creator as (
  select
    p.id,
    p.office_id,
    (
      select o.id
      from public.offices o
      where o.is_active = true
      order by o.created_at
      limit 1
    ) as fallback_office_id
  from public.profiles p
  where p.role in ('superuser', 'admin', 'supervisor')
  order by
    case p.role
      when 'superuser' then 1
      when 'admin' then 2
      else 3
    end
  limit 1
),
prepared_appointments as (
  select
    coalesce(nullif(trim(sa.title), ''), 'Imported appointment') as title,
    nullif(trim(sa.description), '') as description,
    coalesce(
      om.target_office_id,
      o.id,
      o_name.id,
      p_tech.office_id,
      dc.office_id,
      dc.fallback_office_id
    ) as office_id,
    coalesce(
      pm_tech.target_profile_id,
      p_tech_by_name.id,
      dc.id
    ) as technician_profile_id,
    null::uuid as equipment_id,
    coalesce(nullif(trim(sa.client_name), ''), 'Unknown client') as client_name,
    nullif(trim(sa.client_phone), '') as client_phone,
    nullif(trim(sa.client_email), '') as client_email,
    case
      when sa.scheduled_at ~ '^\d{4}-\d{2}-\d{2}' then sa.scheduled_at::timestamptz
      else now()
    end as scheduled_at,
    coalesce(nullif(trim(sa.duration_minutes), '')::int, 60) as duration_minutes,
    public.norm_appointment_status(sa.status) as status,
    nullif(trim(sa.notes), '') as notes,
    dc.id as created_by_profile_id
  from public.stg_agenda sa
  left join public.offices o on o.code = trim(sa.office_code)
  left join public.offices o_name on lower(trim(o_name.name)) = lower(trim(sa.office_code))
  left join public.stg_office_map om on om.source_office_code = trim(sa.office_code)
  left join public.stg_profile_map pm_tech on lower(pm_tech.source_email) = lower(trim(sa.technician_email))
  left join public.profiles p_tech on p_tech.id = pm_tech.target_profile_id
  left join public.profiles p_tech_by_name on lower(trim(p_tech_by_name.full_name)) = lower(trim(sa.technician_email))
  cross join default_creator dc
  where coalesce(trim(sa.title), '') <> ''
)
insert into public.appointments (
  title,
  description,
  office_id,
  technician_profile_id,
  equipment_id,
  client_name,
  client_phone,
  client_email,
  scheduled_at,
  duration_minutes,
  status,
  notes,
  created_by_profile_id
)
select
  pa.title,
  pa.description,
  pa.office_id,
  pa.technician_profile_id,
  pa.equipment_id,
  pa.client_name,
  pa.client_phone,
  pa.client_email,
  pa.scheduled_at,
  pa.duration_minutes,
  pa.status,
  pa.notes,
  pa.created_by_profile_id
from prepared_appointments pa
where pa.office_id is not null
  and pa.technician_profile_id is not null;

-- ---------------------------------------------------------------------------
-- 6) Clients (from service orders and agenda)
-- ---------------------------------------------------------------------------
insert into public.clients (
  full_name,
  phone,
  email,
  address,
  office_id,
  plan_name,
  plan_price,
  payment_day_start,
  payment_day_end,
  cut_day,
  is_active,
  notes,
  created_by_profile_id
)
select distinct
  src.full_name,
  src.phone,
  src.email,
  src.address,
  src.office_id,
  src.plan_name,
  src.plan_price,
  src.payment_day_start,
  src.payment_day_end,
  src.cut_day,
  true,
  null,
  (
    select p.id from public.profiles p
    where p.role in ('superuser', 'admin', 'supervisor')
    limit 1
  )
from (
  select
    coalesce(nullif(trim(sso.client_name), ''), 'Unknown client') as full_name,
    nullif(trim(sso.client_phone), '') as phone,
    lower(nullif(trim(sso.client_email), '')) as email,
    nullif(trim(sso.client_address), '') as address,
    coalesce(om.target_office_id, o.id) as office_id,
    nullif(trim(sso.plan_name), '') as plan_name,
    nullif(trim(sso.plan_price), '')::numeric as plan_price,
    nullif(trim(sso.payment_day_start), '')::smallint as payment_day_start,
    nullif(trim(sso.payment_day_end), '')::smallint as payment_day_end,
    nullif(trim(sso.cut_day), '')::smallint as cut_day
  from public.stg_service_orders sso
  left join public.offices o on o.code = trim(sso.office_code)
  left join public.stg_office_map om on om.source_office_code = trim(sso.office_code)
  union all
  select
    coalesce(nullif(trim(sa.client_name), ''), 'Unknown client') as full_name,
    nullif(trim(sa.client_phone), '') as phone,
    lower(nullif(trim(sa.client_email), '')) as email,
    null as address,
    coalesce(om.target_office_id, o.id) as office_id,
    null as plan_name,
    null as plan_price,
    null as payment_day_start,
    null as payment_day_end,
    null as cut_day
  from public.stg_agenda sa
  left join public.offices o on o.code = trim(sa.office_code)
  left join public.stg_office_map om on om.source_office_code = trim(sa.office_code)
) src
where src.full_name <> 'Unknown client'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 7) Service orders
-- ---------------------------------------------------------------------------
-- Matching strategy for appointment:
-- 1) exact title + client_name
-- 2) if not found, latest appointment for same client name
insert into public.service_orders (
  appointment_id,
  title,
  description,
  work_performed,
  parts_used,
  labor_hours,
  total_cost,
  status,
  created_by_profile_id,
  client_address,
  client_email,
  service_type,
  contract_type,
  installation_date,
  plan_name,
  plan_price,
  payment_day_start,
  payment_day_end,
  cut_day,
  suspension_day,
  suspension_time,
  payment_installation,
  payment_monthly,
  payment_insurance,
  payment_other_concept,
  payment_total,
  ip_address,
  replaced_equipment,
  onu_model,
  onu_serial,
  onu_mac,
  signal_strength,
  cable_drop_meters,
  connectors_count,
  ssid_main,
  ssid_guest,
  wifi_password,
  nap_box,
  fiber_port,
  auth_data_sharing,
  auth_promotions,
  auth_invoice,
  auth_rights_letter,
  auth_contract,
  authorized_email,
  client_id
)
select
  coalesce(
    a_exact.id,
    a_fallback.id
  ) as appointment_id,
  coalesce(nullif(trim(sso.appointment_title), ''), 'Imported service order') as title,
  nullif(trim(sso.notes), '') as description,
  nullif(trim(sso.work_performed), '') as work_performed,
  nullif(trim(sso.parts_used), '') as parts_used,
  nullif(trim(sso.labor_hours), '')::numeric as labor_hours,
  nullif(trim(sso.total_cost), '')::numeric as total_cost,
  case
    when lower(trim(coalesce(sso.status, ''))) in ('draft','in-progress','completed','signed')
      then lower(trim(sso.status))
    else 'draft'
  end as status,
  coalesce(
    pm_tech.target_profile_id,
    (
      select p.id from public.profiles p
      where p.role in ('superuser', 'admin', 'supervisor')
      limit 1
    )
  ) as created_by_profile_id,
  nullif(trim(sso.client_address), '') as client_address,
  nullif(trim(sso.client_email), '') as client_email,
  case
    when lower(trim(coalesce(sso.service_type, ''))) in ('instalacion_fibra','mantenimiento','retiro','cambio_equipo','otro')
      then lower(trim(sso.service_type))
    else null
  end as service_type,
  case
    when lower(trim(coalesce(sso.contract_type, ''))) in ('comodato','venta','otro')
      then lower(trim(sso.contract_type))
    else null
  end as contract_type,
  case when sso.installation_date ~ '^\d{4}-\d{2}-\d{2}$' then sso.installation_date::date else null end,
  nullif(trim(sso.plan_name), '') as plan_name,
  nullif(trim(sso.plan_price), '')::numeric as plan_price,
  nullif(trim(sso.payment_day_start), '')::smallint as payment_day_start,
  nullif(trim(sso.payment_day_end), '')::smallint as payment_day_end,
  nullif(trim(sso.cut_day), '')::smallint as cut_day,
  nullif(trim(sso.suspension_day), '')::smallint as suspension_day,
  nullif(trim(sso.suspension_time), '') as suspension_time,
  coalesce(nullif(trim(sso.payment_installation), '')::numeric, 0),
  coalesce(nullif(trim(sso.payment_monthly), '')::numeric, 0),
  coalesce(nullif(trim(sso.payment_insurance), '')::numeric, 0),
  nullif(trim(sso.payment_other_concept), ''),
  coalesce(nullif(trim(sso.payment_total), '')::numeric, 0),
  nullif(trim(sso.ip_address), ''),
  nullif(trim(sso.replaced_equipment), ''),
  nullif(trim(sso.onu_model), ''),
  nullif(trim(sso.onu_serial), ''),
  nullif(trim(sso.onu_mac), ''),
  nullif(trim(sso.signal_strength), '')::numeric,
  nullif(trim(sso.cable_drop_meters), '')::int,
  nullif(trim(sso.connectors_count), '')::smallint,
  nullif(trim(sso.ssid_main), ''),
  nullif(trim(sso.ssid_guest), ''),
  nullif(trim(sso.wifi_password), ''),
  nullif(trim(sso.nap_box), ''),
  nullif(trim(sso.fiber_port), ''),
  public.parse_bool(sso.auth_data_sharing),
  public.parse_bool(sso.auth_promotions),
  public.parse_bool(sso.auth_invoice),
  public.parse_bool(sso.auth_rights_letter),
  public.parse_bool(sso.auth_contract),
  nullif(trim(sso.authorized_email), ''),
  c.id as client_id
from public.stg_service_orders sso
left join public.stg_profile_map pm_tech
  on lower(pm_tech.source_email) = lower(trim(sso.technician_email))
left join public.appointments a_exact
  on a_exact.title = trim(sso.appointment_title)
 and a_exact.client_name = trim(sso.client_name)
left join lateral (
  select a.id
  from public.appointments a
  where a.client_name = trim(sso.client_name)
  order by a.scheduled_at desc
  limit 1
) a_fallback on true
left join public.clients c
  on lower(coalesce(c.email, '')) = lower(coalesce(trim(sso.client_email), ''))
 and c.full_name = trim(sso.client_name)
where coalesce(
  a_exact.id,
  a_fallback.id
) is not null;

commit;

-- ---------------------------------------------------------------------------
-- Validation checks (run after commit)
-- ---------------------------------------------------------------------------
-- select count(*) as products_count from public.products;
-- select count(*) as equipment_count from public.equipment;
-- select count(*) as movements_count from public.equipment_movements;
-- select count(*) as appointments_count from public.appointments;
-- select count(*) as clients_count from public.clients;
-- select count(*) as service_orders_count from public.service_orders;
--
-- Unknown equipment statuses in staging:
-- select distinct from_status, to_status
-- from public.stg_inventory_movements
-- where public.norm_equipment_status(from_status) is null
--    or public.norm_equipment_status(to_status) is null;
--
-- Rows without mapped office:
-- select source_row_id, office_code
-- from public.stg_agenda sa
-- where not exists (select 1 from public.offices o where o.code = trim(sa.office_code))
--   and not exists (select 1 from public.stg_office_map om where om.source_office_code = trim(sa.office_code));
