-- Phase 9: split service types by technology (fibra/antena) and operation (instalación/soporte)

begin;

update public.service_orders
set service_type = 'soporte_fibra'
where service_type = 'mantenimiento';

alter table public.service_orders
  drop constraint if exists service_orders_service_type_check;

alter table public.service_orders
  add constraint service_orders_service_type_check
  check (
    service_type is null
    or service_type in (
      'instalacion_fibra',
      'instalacion_antena',
      'soporte_fibra',
      'soporte_antena',
      'retiro',
      'cambio_equipo',
      'otro'
    )
  );

commit;
