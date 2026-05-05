# Schedule Management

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

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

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
