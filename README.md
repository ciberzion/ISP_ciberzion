# CiberZion

A web app for ISP operations management, including agenda, service orders, inventory, movements, products, offices, technicians, reports, and role-based access.

Built with React + TypeScript + Vite and connected to Supabase.

## Tech Stack

- React 19 + TypeScript
- Vite
- React Hook Form + Zod
- Supabase (Auth, Postgres, Storage)
- jsPDF (PDF generation)
- XLSX (Excel export)
- Tailwind CSS

## Requirements

- Node.js 20+ (recommended)
- npm 10+
- A Supabase project

## Environment Variables

Copy `.env.example` to `.env` and fill in values. `.env` is gitignored — never commit real tokens.

Browser-safe keys use the `VITE_` prefix. **Do not** put the Supabase Management API personal access token in any `VITE_*` variable (it would be exposed in the client bundle).

### Supabase Management API (auth rate limits)

To raise auth rate limits (e.g. emails/hour) via the [Management API](https://supabase.com/docs/reference/api), add to `.env`:

```env
SUPABASE_ACCESS_TOKEN=your_personal_access_token
SUPABASE_PROJECT_REF=your_project_ref
```

- **Token:** [Supabase Dashboard → Account → Access Tokens](https://supabase.com/dashboard/account/tokens)
- **Project ref:** Project **Settings → General → Reference ID** (same as the subdomain in `https://<ref>.supabase.co`)

Then run (Node 20+ loads `.env` automatically for this script):

```bash
npm run supabase:patch-auth-rate-limits
```

Defaults: `rate_limit_email_sent=50`, `rate_limit_sms_sent=100`, `rate_limit_token_refresh=500`. Override with `RATE_LIMIT_EMAIL_SENT`, `RATE_LIMIT_SMS_SENT`, `RATE_LIMIT_TOKEN_REFRESH` if needed.

Equivalent `curl` (after exporting the same variables in your shell):

```bash
curl -X PATCH "https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}/config/auth" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"rate_limit_email_sent":50,"rate_limit_sms_sent":100,"rate_limit_token_refresh":500}'
```

See `.env.example` for `VITE_SUPABASE_*` and optional `VITE_AUTH_EMAIL_REDIRECT_URL`.

### Supabase Auth URLs (confirm email)

If confirmation emails still point at `localhost`, check **Supabase Dashboard → Authentication → URL Configuration**:

1. **Site URL** — set to your production app, e.g. `https://ciberzion.vercel.app` (used as fallback when no `emailRedirectTo` is sent).
2. **Redirect URLs** — add every origin you use, e.g. `http://localhost:5173/**`, `https://ciberzion.vercel.app/**` (and your custom domain if you have one). The link in the email must match an allowed redirect.

The app sends `emailRedirectTo` from the page where the user signs up (or from `VITE_AUTH_EMAIL_REDIRECT_URL` if set), so registering on Vercel uses the Vercel URL as long as it is allowlisted.

## Getting Started

```bash
npm install
npm run dev
```

Default local URL: `http://localhost:5173`

## Available Scripts

- `npm run dev` - Start local development server
- `npm run build` - Type-check and create production build
- `npm run preview` - Preview production build locally
- `npm run lint` - Run ESLint
- `npm run supabase:patch-auth-rate-limits` - PATCH auth rate limits via Management API (requires `SUPABASE_*` in `.env`, Node 20+)

## Database

Supabase SQL migrations are located in `supabase/migrations`.

Apply pending migrations in order in your Supabase project before testing new features that depend on schema or RLS changes.

## Deployment

This project can be deployed with Vercel.

```bash
npm run build
vercel --prod
```

Make sure your Vercel project includes:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## Project Structure

```text
src/app/pages/        Main screens/modules
src/components/       Reusable UI
src/lib/              Supabase clients and business logic
src/types/            Shared TypeScript types
supabase/migrations/  SQL migrations
supabase/seed/        Seed scripts
```
