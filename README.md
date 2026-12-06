# Reachly

Reachly is a Next.js App Router + Supabase platform for discovering startups, identifying founders, enriching and verifying founder contact details, matching founders to user profiles, and managing personalized outreach.

> **Milestone 1 + Phase A + Phase B Status**: Foundation, CSV startup importer, and permitted public source connectors (`wikidata`, `yc_oss`, `github`) are implemented. See [docs/startup-data-sourcing.md](./docs/startup-data-sourcing.md) and [docs/public-source-connectors.md](./docs/public-source-connectors.md).

## Technology Stack

- **Framework**: Next.js 16 (App Router) & React 19
- **Language**: TypeScript 5 (strict mode)
- **Styling & UI**: Tailwind CSS v4, Base UI (`@base-ui/react`), shadcn, Lucide icons
- **Backend & Auth**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`) + PostgreSQL with Row Level Security
- **Validation**: Zod

## Prerequisites

- **Node.js** 20+ and **npm**
- A **Supabase** project (or local Supabase CLI for running migrations)

## Installation

```bash
npm install
```

## Environment Variable Setup

1. Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

2. Fill in your Supabase project credentials in `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Your Supabase public anon key (or use `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
- `SUPABASE_SERVICE_ROLE_KEY`: Your Supabase service-role key (**server-only**; never prefix with `NEXT_PUBLIC_`).

`.gitignore` excludes all `.env*` files while keeping `.env.example` tracked.

## Local Development Commands

```bash
npm run dev        # Start the Next.js development server
npm run build      # Build for production
npm run start      # Start the production server
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript type checking (tsc --noEmit)
```

## Supabase Migration Setup

The initial database schema and RLS policies live at:

- `supabase/migrations/20261205000000_initial_schema.sql`

To apply the migration to your Supabase project:

- **Using Supabase CLI**:
  ```bash
  supabase link --project-ref <your-project-ref>
  supabase db push
  ```
- **Using Supabase Dashboard**:
  Open the **SQL Editor** in your Supabase project and execute the contents of `supabase/migrations/20261205000000_initial_schema.sql`.

## Security Notes

- **Row Level Security (RLS)** is enabled on all 9 tables (`profiles`, `startups`, `founders`, `founder_emails`, `data_sources`, `discovery_jobs`, `matches`, `email_drafts`, `outreach`).
- **`founder_emails` protection**: Authenticated users can only read a founder's email address if they have a corresponding row in `matches` for that founder.
- **Catalog protection**: `startups`, `founders`, `founder_emails`, and `data_sources` cannot be inserted, updated, or deleted by normal authenticated users; only trusted backend operations using `SUPABASE_SERVICE_ROLE_KEY` can modify them.
- **Never expose `SUPABASE_SERVICE_ROLE_KEY`** in client components, browser bundles, or `NEXT_PUBLIC_*` variables.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full details on module boundaries, database relationships, and the security model.
