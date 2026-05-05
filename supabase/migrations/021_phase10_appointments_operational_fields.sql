-- Phase 10 - Appointment operational fields for ISP scheduling workflow
-- Keeps legacy columns for compatibility while adding required operational data.

alter table public.appointments
  add column if not exists scheduled_by text,
  add column if not exists service_type text,
  add column if not exists is_open_schedule boolean not null default false,
  add column if not exists community text,
  add column if not exists google_maps_url text,
  add column if not exists equipment_insurance text
    check (equipment_insurance in ('si', 'no', 'servicio_comodato')),
  add column if not exists last_equipment_replacement_date date,
  add column if not exists current_plan text,
  add column if not exists current_ip text,
  add column if not exists total_charge numeric(12,2);
