-- Phase 10 - Public register technicians must include office
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_role text;
  user_full_name text;
  user_office_id uuid;
begin
  user_role := coalesce(new.raw_user_meta_data->>'role', 'user');
  user_full_name := coalesce(new.raw_user_meta_data->>'full_name', new.email);
  user_office_id := nullif(new.raw_user_meta_data->>'office_id', '')::uuid;

  if user_role = 'technician' and user_office_id is null then
    raise exception 'Technician registration requires office_id';
  end if;

  insert into public.profiles (id, full_name, email, role, office_id, is_active)
  values (new.id, user_full_name, new.email, user_role, user_office_id, true);

  return new;
end;
$$;
