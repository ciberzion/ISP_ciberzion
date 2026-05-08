-- Phase 10 hotfix: allow deleting profiles referenced by appointments.
-- Keep appointment history by unassigning technician instead of blocking deletion.

alter table public.appointments
  alter column technician_profile_id drop not null;

alter table public.appointments
  drop constraint if exists appointments_technician_profile_id_fkey;

alter table public.appointments
  add constraint appointments_technician_profile_id_fkey
  foreign key (technician_profile_id)
  references public.profiles(id)
  on delete set null;
