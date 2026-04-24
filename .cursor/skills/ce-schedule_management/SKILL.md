---
name: ce-schedule-management
description: Build the ISP inventory and agenda system in strict phased order from isp_prompt.docx, with clear initial project structure and incremental Supabase schema/RLS creation per phase. Use when implementing this repository, planning build steps, or creating role/auth/inventory/agenda features.
---

# ce-schedule_management

## Source of Truth

- Treat `isp_prompt.docx` as the canonical requirements source.
- If implementation details conflict with assumptions, follow the docx rules.
- Do not widen scope (no mobile app, no custom backend for MVP, no Google auth).

## Non-Negotiable Platform Rules

- Frontend stack: React + Vite.
- Data/auth/backend platform: Supabase (Postgres, Auth, RLS, Realtime, Storage).
- Auth method: email + password only.
- Public self-registration roles: `user`, `technician` only.
- Privileged roles:
  - `superuser`: manual seed/bootstrap only.
  - `admin`: created by superuser only (invite/internal flow).
  - `supervisor`: internal creation only by admin or superuser.
- RLS is the true permission layer; frontend guards are UX only.

## First-Time Setup Objective (Structure First)

When this skill is used at the beginning of implementation, create/verify a clear structure before feature coding:

1. App skeleton and route/page placeholders.
2. Shared libraries (`supabase`, auth helpers, typed models).
3. Role model and permission matrix documented in code comments or constants.
4. Migration folder with phased SQL files.
5. Baseline RLS helper functions/policies scaffold.

Do not jump into deep feature logic before this structure exists.

## Required Build Sequence (Strict Phases)

Always implement in this order and finish each phase baseline before moving forward.

### Phase 1 - Foundation

- Initialize React + Vite app structure.
- Set up Supabase client and env wiring.
- Implement authentication pages (`Login`, `Register`).
- Implement public registration restrictions (`user`, `technician` only).
- Implement internal user management flows for privileged role creation.
- Seed first `superuser` via secure/manual path.
- Create initial schema and core RLS policies.

### Phase 2 - Inventory Core

- Product catalog CRUD (superuser-managed).
- Equipment tracking table + filters (office, product, status).
- Barcode-assisted equipment entry.
- Assignment/exit workflow.
- Movement logs.
- Stock alerts via Realtime.

### Phase 3 - Technician Control

- Technician assignment controls.
- Blocking logic.
- Justification request flow.
- Equipment lifecycle timeline.

### Phase 4 - Agenda

- Calendar views (week/month).
- Appointment create/edit.
- Reassign/reschedule with history.
- Technician-filtered views.

### Phase 5 - Service Orders

- Service order creation form.
- Client signature capture.
- PDF generation.
- Upload PDFs to Supabase Storage.
- Auto-update appointment status after order completion.

### Phase 6 - Reports

- Filterable report views.
- Excel export (SheetJS).

## Supabase Schema and RLS Workflow (Phase-Gated)

For every phase, use this database sequence:

1. Define only the tables needed for that phase.
2. Add constraints, indexes, and foreign keys for those tables.
3. Enable RLS immediately on new tables.
4. Add role-aware policies per table (`profiles.role`, `profiles.office_id`, `auth.uid()`).
5. Validate read/write behavior per role before app wiring is considered done.

Never generate all tables for all phases upfront.

## Minimum Core Data Model Expectations

- `profiles` must map `auth.users.id` and include:
  - `full_name`
  - `email`
  - `role` in (`superuser`, `admin`, `supervisor`, `technician`, `user`)
  - `office_id` (nullable initially where allowed)
  - `is_active`
  - timestamps
- Office scoping and role checks must be enforced in RLS, not only UI.

## Delivery Discipline for Each Task

When executing any implementation task with this skill:

1. Identify the current phase.
2. Confirm the requested change belongs to that phase.
3. If it belongs to a later phase, either:
   - defer it, or
   - create only minimal stubs without full behavior.
4. Apply schema + RLS changes first (if needed), then app logic.
5. Keep auth and role safety checks in place at both UI and DB layers.

## Definition of Done per Phase

- Routes/pages for the phase exist and are wired.
- Supabase schema for phase entities exists via migration SQL.
- RLS enabled and policies tested for all 5 roles.
- No rule violations for registration and privileged role creation.
- No implementation that contradicts `isp_prompt.docx`.
