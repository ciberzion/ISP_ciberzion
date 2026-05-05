-- Phase 6 - Reports schema
-- Source of truth: SKILL.md Phase 6 requirements
-- Views for filterable report data

-- Equipment status report view
create or replace view public.equipment_status_report as
select
  e.id,
  e.barcode,
  e.serial_number,
  p.name as product_name,
  p.sku,
  e.status,
  e.assigned_to_profile_id,
  pr.full_name as assigned_to_name,
  e.assigned_at,
  o.name as office_name,
  o.code as office_code,
  e.created_at,
  e.updated_at
from public.equipment e
left join public.products p on e.product_id = p.id
left join public.profiles pr on e.assigned_to_profile_id = pr.id
left join public.offices o on e.office_id = o.id
where e.is_active = true;

-- Appointment summary report view
create or replace view public.appointment_summary_report as
select
  a.id,
  a.title,
  a.client_name,
  a.client_phone,
  a.client_email,
  a.scheduled_at,
  a.duration_minutes,
  a.status,
  p.full_name as technician_name,
  p.role as technician_role,
  o.name as office_name,
  o.code as office_code,
  a.created_by_profile_id,
  cb.full_name as created_by_name,
  a.created_at,
  a.updated_at
from public.appointments a
join public.profiles p on a.technician_profile_id = p.id
join public.offices o on a.office_id = o.id
join public.profiles cb on a.created_by_profile_id = cb.id;

-- Service order summary report view
create or replace view public.service_order_summary_report as
select
  so.id,
  so.title,
  so.work_performed,
  so.parts_used,
  so.labor_hours,
  so.total_cost,
  so.status,
  so.completed_at,
  a.title as appointment_title,
  a.client_name,
  a.scheduled_at as appointment_date,
  p.full_name as technician_name,
  o.name as office_name,
  o.code as office_code,
  cb.full_name as created_by_name,
  so.created_at,
  so.updated_at
from public.service_orders so
join public.appointments a on so.appointment_id = a.id
join public.profiles p on a.technician_profile_id = p.id
join public.offices o on a.office_id = o.id
join public.profiles cb on so.created_by_profile_id = cb.id;

-- Equipment movement history report view
create or replace view public.equipment_movement_report as
select
  em.id,
  em.equipment_id,
  e.barcode,
  e.serial_number,
  p.name as product_name,
  p.sku,
  em.from_status,
  em.to_status,
  em.from_profile_id,
  fp.full_name as from_profile_name,
  em.to_profile_id,
  tp.full_name as to_profile_name,
  em.notes,
  em.moved_by_profile_id,
  mb.full_name as moved_by_name,
  o.name as office_name,
  o.code as office_code,
  em.moved_at
from public.equipment_movements em
join public.equipment e on em.equipment_id = e.id
join public.products p on e.product_id = p.id
left join public.profiles fp on em.from_profile_id = fp.id
left join public.profiles tp on em.to_profile_id = tp.id
join public.profiles mb on em.moved_by_profile_id = mb.id
left join public.offices o on e.office_id = o.id
order by em.moved_at desc;

-- Technician workload report view
create or replace view public.technician_workload_report as
select
  p.id as technician_id,
  p.full_name as technician_name,
  p.email,
  p.role,
  o.name as office_name,
  o.code as office_code,
  count(a.id) as total_appointments,
  count(case when a.status = 'completed' then 1 end) as completed_appointments,
  count(case when a.status = 'scheduled' then 1 end) as scheduled_appointments,
  count(case when a.status = 'in-progress' then 1 end) as in_progress_appointments,
  count(so.id) as total_service_orders,
  count(case when so.status = 'completed' then 1 end) as completed_service_orders,
  sum(so.labor_hours) as total_labor_hours,
  sum(so.total_cost) as total_revenue
from public.profiles p
left join public.offices o on p.office_id = o.id
left join public.appointments a on a.technician_profile_id = p.id
left join public.service_orders so on so.appointment_id = a.id
where p.role in ('technician', 'supervisor')
  and p.is_active = true
group by p.id, p.full_name, p.email, p.role, o.name, o.code;

-- Enable RLS on views (views inherit RLS from underlying tables)
-- Note: Views automatically inherit RLS from their source tables

-- Grant appropriate permissions
grant select on public.equipment_status_report to authenticated;
grant select on public.appointment_summary_report to authenticated;
grant select on public.service_order_summary_report to authenticated;
grant select on public.equipment_movement_report to authenticated;
grant select on public.technician_workload_report to authenticated;