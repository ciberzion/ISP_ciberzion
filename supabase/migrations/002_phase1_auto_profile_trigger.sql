-- Phase 1 - Auto-create profiles on auth.users insert
-- Ensures profiles are created even if email confirmation is required.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_role text;
  user_full_name text;
begin
  -- Extract role from user metadata (defaults to 'user' if not provided)
  user_role := coalesce(
    new.raw_user_meta_data->>'role',
    'user'
  );

  -- Extract full_name from user metadata
  user_full_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.email
  );

  -- Insert profile for new auth user
  insert into public.profiles (id, full_name, email, role, is_active)
  values (
    new.id,
    user_full_name,
    new.email,
    user_role,
    true
  );

  return new;
end;
$$;

-- Drop existing trigger if it exists
drop trigger if exists on_auth_user_created on auth.users;

-- Create trigger
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
