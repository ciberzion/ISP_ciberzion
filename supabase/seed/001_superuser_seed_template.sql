-- Phase 1 secure bootstrap template.
-- Run manually in Supabase SQL editor after replacing placeholders.
-- Never commit real emails or IDs with credentials.

insert into public.profiles (id, full_name, email, role, office_id, is_active)
values (
  '00000000-0000-0000-0000-000000000000', -- Replace with auth.users.id
  'Initial Superuser',
  'replace-me@example.com',
  'superuser',
  null,
  true
)
on conflict (id) do update
set
  full_name = excluded.full_name,
  email = excluded.email,
  role = excluded.role,
  office_id = excluded.office_id,
  is_active = excluded.is_active;
