-- Phase 10 - Service order evidence photos

alter table public.service_orders
  add column if not exists evidence_photo_urls text[] default '{}';
