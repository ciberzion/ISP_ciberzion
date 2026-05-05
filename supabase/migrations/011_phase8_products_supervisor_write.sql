-- Phase 8 extension - allow supervisor to create/edit products

drop policy if exists "products_write_superuser" on public.products;
drop policy if exists "products_insert_superuser_supervisor" on public.products;
drop policy if exists "products_update_superuser_supervisor" on public.products;

create policy "products_insert_superuser_supervisor"
  on public.products
  for insert
  to authenticated
  with check (private.current_role() in ('superuser', 'supervisor'));

create policy "products_update_superuser_supervisor"
  on public.products
  for update
  to authenticated
  using (private.current_role() in ('superuser', 'supervisor'))
  with check (private.current_role() in ('superuser', 'supervisor'));
