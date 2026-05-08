-- Phase 1 Foundation schema
-- Source of truth: isp_prompt.docx

-- Offices are needed before profiles.office_id FK.
create table if not exists public.offices (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role text not null check (role in ('superuser', 'admin', 'supervisor', 'technician', 'user')),
  office_id uuid references public.offices(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.offices enable row level security;
alter table public.profiles enable row level security;

-- Role helper from profile row. SECURITY DEFINER intentionally in private schema.
create schema if not exists private;

create or replace function private.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
$$;

create or replace function private.current_office_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.office_id
  from public.profiles p
  where p.id = auth.uid()
$$;

revoke all on function private.current_role() from public;
revoke all on function private.current_office_id() from public;
grant execute on function private.current_role() to authenticated;
grant execute on function private.current_office_id() to authenticated;

-- Profiles policies
create policy "profiles_select_self"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

create policy "profiles_select_superuser_admin"
  on public.profiles
  for select
  to authenticated
  using (
    private.current_role() = 'superuser'
    or (
      private.current_role() = 'admin'
      and office_id is not distinct from private.current_office_id()
    )
  );

create policy "profiles_insert_self_public_roles"
  on public.profiles
  for insert
  to authenticated
  with check (
    id = auth.uid()
    and role in ('user', 'technician')
  );

create policy "profiles_insert_privileged"
  on public.profiles
  for insert
  to authenticated
  with check (
    (
      private.current_role() = 'superuser'
      and role in ('admin', 'supervisor', 'technician', 'user')
    )
    or (
      private.current_role() = 'admin'
      and role in ('supervisor', 'technician', 'user')
      and office_id is not distinct from private.current_office_id()
    )
  );

create policy "profiles_update_privileged"
  on public.profiles
  for update
  to authenticated
  using (
    private.current_role() = 'superuser'
    or (
      private.current_role() = 'admin'
      and office_id is not distinct from private.current_office_id()
      and role <> 'superuser'
    )
  )
  with check (
    private.current_role() = 'superuser'
    or (
      private.current_role() = 'admin'
      and office_id is not distinct from private.current_office_id()
      and role <> 'superuser'
    )
  );

-- Offices policies
create policy "offices_select_authenticated"
  on public.offices
  for select
  to authenticated
  using (true);

create policy "offices_write_superuser"
  on public.offices
  for all
  to authenticated
  using (private.current_role() = 'superuser')
  with check (private.current_role() = 'superuser');

-- Base grants (required in addition to RLS policies)
grant usage on schema public to anon, authenticated, service_role;
grant select on public.offices to authenticated;
grant select, insert, update on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Phase 1 extension: auto-create profiles on auth.users insert
-- (merged from former 002_phase1_auto_profile_trigger.sql)
-- ---------------------------------------------------------------------------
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
  user_role := coalesce(new.raw_user_meta_data->>'role', 'user');
  user_full_name := coalesce(new.raw_user_meta_data->>'full_name', new.email);

  insert into public.profiles (id, full_name, email, role, is_active)
  values (new.id, user_full_name, new.email, user_role, true);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
