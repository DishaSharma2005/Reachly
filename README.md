# Reachly

**Reachly** is an autonomous startup intelligence and cold-outreach platform built with **Next.js 16 (App Router)**, **TypeScript**, and **Supabase**. It helps students and job-seekers discover high-growth startups (with a focus on Indian startups), identify founders, infer and MX-verify founder emails, match startups against their CV/profile with explainable scores, and generate personalized cold-outreach drafts.

---

## What the System Can Do

1. **Multi-Source Startup Discovery (`/dashboard`, `/startups`)**
   - **Curated CSV Import**: Upload UTF-8 CSV files (`name`, `source_url`, and optional metadata) via `/api/discovery/import-csv`.
   - **Public Source Connectors**: Run autonomous discovery jobs via `/api/discovery/run` across 4 connectors:
     - `yc_oss`: YC Open Source startup directory
     - `github`: Public GitHub organizations and repositories
     - `wikidata`: Wikidata company/startup records
     - `web_search`: Live web search results
   - **Normalization & Deduplication**: Normalizes company names/domains, deduplicates against existing `startups` records, and logs provenance in `discovery_jobs` and `data_sources`.

2. **Automated Founder Discovery (`/startups/[id]`)**
   - Inspects a startup's official website and public team/about subpages (respecting `robots.txt`), with a web-search fallback, to extract and deduplicate founders into `founders`.

3. **Founder Email Enrichment & DNS MX Verification (`/founders/[id]`)**
   - Generates ranked corporate email candidates (`first@domain`, `first.last@domain`, `flast@domain`, `firstlast@domain`) from the founder's name and startup domain.
   - Verifies the startup domain's **DNS MX records** using Node's `dns/promises` (`$0` cost, no paid email API required) and stores candidates, confidence scores, and MX metadata in `founder_emails`.

4. **CV / Resume Upload & Profile Extraction (`/profile`)**
   - Parses uploaded PDF resumes using `pdfjs-dist` (`POST /api/profile/upload-cv`), extracts structured skills, roles, interests, and bio (`profiles`), and persists resumes in Supabase Storage.

5. **Explainable Startup Matching (`/matches`)**
   - Scores startups against the user's profile (`POST /api/matches/recalculate`) and produces transparent match scores and human-readable reasons.

6. **AI-Personalized Outreach & Tracking (`/founders/[id]`, `/outreach`)**
   - Generates tailored cold-email subject lines and bodies (`POST /api/outreach/draft`), supports test-sending (`POST /api/outreach/test-send`), and tracks outreach statuses (`PATCH /api/outreach/[id]`).

---

## Architecture & Approach Followed

Reachly follows a **strictly layered, server-first architecture** separating UI, HTTP API routes, pure domain/service logic, and Supabase persistence:

```text
app/ (UI Pages + API Route Handlers)
  ├── app/page.tsx                  → Landing hero (ColdEmailCrowdHero)
  ├── app/(dashboard)/              → Authenticated workspace (dashboard, startups, matches, outreach, profile)
  └── app/api/                      → Zod-validated REST endpoints
        │
        ▼
services/ (Pure Business Logic & Connectors)
  ├── connectors/                   → yc_oss, github, wikidata, web_search + registry
  ├── company-extraction/           → Domain/name normalization, deduplication, provenance
  ├── discovery/                    → CSV importer & connector runner
  ├── founder-discovery/            → Website/subpage extraction (robots-aware) + web fallback
  ├── email-enrichment/             → Pattern candidate generation + persistence
  ├── email-verification/           → Zero-cost DNS MX record verification
  ├── profile-extraction/           → PDF parsing (pdfjs-dist) & profile structuring
  ├── matching/                     → Explainable profile-to-startup scoring
  ├── email-generation/             → Personalized cold email drafting
  └── llm/                          → Local/configured LLM integration (Ollama helper)
        │
        ▼
lib/supabase/ + supabase/migrations/
  ├── client.ts / server.ts         → User-scoped SSR/browser Supabase clients (RLS enforced)
  └── admin.ts                      → Server-only service-role client for catalog writes
```

### Key Design Decisions
- **Zero-Paid-API Sourcing & Verification**: Instead of locking core workflows behind paid APIs (like Clearbit, Hunter, or Apollo), Reachly combines public directories (`yc_oss`, `github`, `wikidata`), robots-respecting website inspection, pattern-based email inference, and native DNS MX verification.
- **Provenance & Deduplication First**: Every imported or discovered startup is normalized by domain and name before insertion, preventing duplicate catalog entries and tracking where each record came from.
- **Strict Client/Server Boundary**: Sensitive operations (`SUPABASE_SERVICE_ROLE_KEY`, PDF parsing, DNS MX checks, connector crawling) run exclusively on the server (`server-only`), while all user-facing tables enforce Supabase Row Level Security (RLS).
- **Next.js 16 `cacheComponents` Compatibility**: Authenticated Server Components wrap dynamic `cookies()` / `supabase.auth.getUser()` reads inside `<Suspense>` + `await connection()`.

---

## End-to-End Example Workflow

Here is how a user goes from a blank account to a personalized cold email in Reachly:

1. **Discover Startups**: On `/dashboard`, choose **YC Open Source Directory** (or upload `data/curated/indian-startups.csv`), set Location to `India`, and click **Run Auto-Discovery**. Reachly fetches startups (e.g., **Zepto**, **Razorpay**, **Sarvam AI**), normalizes their domains (`zepto.co.in`, `sarvam.ai`), deduplicates them, and logs the job in **Import History**.
2. **Upload Your CV**: On `/profile`, upload your resume PDF. Reachly extracts your skills (e.g., `TypeScript`, `Next.js`, `Python`, `Distributed Systems`) and target roles.
3. **Compute Matches**: On `/matches`, click **Recalculate Matches**. Reachly scores startups against your profile and explains why each startup is a fit.
4. **Discover Founders & Verify Emails**: Open a matched startup (`/startups/[id]`) and click **Discover Founders**. Reachly inspects the startup's website (`/about`, `/team`) to find founders, then on `/founders/[id]` runs **Enrich Email** to generate `first@domain` / `first.last@domain` candidates and verify that the domain's DNS MX records are active.
5. **Draft & Send Outreach**: In the **Outreach Studio** on `/founders/[id]`, generate a personalized email referencing your matched skills and the startup's context, send a test email, and track replies in `/outreach`.

---

## Technology Stack

- **Framework**: Next.js 16 (App Router) & React 19
- **Language**: TypeScript 5 (strict mode)
- **Styling & UI**: Tailwind CSS v4, Base UI (`@base-ui/react`), shadcn, Motion (`motion`), Lucide icons
- **Backend & Auth**: Supabase (`@supabase/supabase-js`, `@supabase/ssr`) + PostgreSQL with Row Level Security
- **Parsing & Scraping**: `pdfjs-dist`, `cheerio`, Node `dns/promises`
- **Validation**: Zod

---

## Installation & Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- A **Supabase** project (or local Supabase CLI)

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/DishaSharma2005/Reachly.git
cd Reachly
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase credentials:

```bash
cp .env.example .env.local
```

- `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Your Supabase public anon key (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
- `SUPABASE_SERVICE_ROLE_KEY`: Your Supabase service-role key (**server-only**; never prefix with `NEXT_PUBLIC_`)

> `.gitignore` excludes all `.env*` files while keeping `.env.example` tracked.

### 3. Apply Supabase Database Migrations

The database schema, integrity constraints, RLS policies, and resume storage bucket live in:
- `supabase/migrations/20261205000000_initial_schema.sql`
- `supabase/migrations/20261205213500_phase_a_integrity_constraints.sql`
- `supabase/migrations/20261206000000_phase_5_resumes_storage.sql`

Apply them using the **Supabase CLI**:
```bash
supabase link --project-ref <your-project-ref>
supabase db push
```
Or run each migration file in order inside the **Supabase Dashboard SQL Editor**.

### 4. Run Locally

```bash
npm run dev        # Start the Next.js development server (http://localhost:3000)
npm run build      # Build for production
npm run start      # Start the production server
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript type checking (tsc --noEmit)
```

---

## Security & RLS Model

- **Row Level Security (RLS)** is enabled on all core tables (`profiles`, `startups`, `founders`, `founder_emails`, `data_sources`, `discovery_jobs`, `matches`, `email_drafts`, `outreach`).
- **`founder_emails` protection**: Authenticated users can only read founder email records when linked through their own `matches`.
- **Catalog protection**: Shared catalog tables (`startups`, `founders`, `founder_emails`, `data_sources`) cannot be mutated directly by client sessions; writes go through trusted server-side operations using `SUPABASE_SERVICE_ROLE_KEY`.

For deeper module boundaries and schema details, see [ARCHITECTURE.md](./ARCHITECTURE.md), [docs/startup-data-sourcing.md](./docs/startup-data-sourcing.md), and [docs/public-source-connectors.md](./docs/public-source-connectors.md).
