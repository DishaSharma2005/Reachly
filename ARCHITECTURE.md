# Reachly Architecture

Reachly is a Next.js App Router application backed by Supabase (PostgreSQL + Auth + Row Level Security) designed to discover early-stage startups, identify founders, enrich and verify founder contact emails, match founders to user profiles, and generate personalized outreach.

---

## 1. Directory Responsibilities

- **`app/`**: Next.js App Router routes, layouts, pages, Server Actions, and API Route Handlers. Handles request/response lifecycles, authentication checks, and UI rendering.
- **`components/`**: Reusable React UI components, including `components/ui/` primitives (built with Base UI / shadcn patterns and Tailwind CSS).
- **`lib/`**: Shared infrastructure utilities and client factories.
  - `lib/supabase/client.ts`: Browser-side Supabase client (`createBrowserClient<Database>`) using public environment variables only.
  - `lib/supabase/server.ts`: Per-request server-side Supabase client (`createServerClient<Database>`) integrated with Next.js `cookies()`.
  - `lib/utils.ts`: General-purpose UI/class-merging helpers.
- **`services/`**: Modular domain services, separated by pipeline stage:
  - `services/discovery/`: Orchestrates discovery jobs and coordinates connectors and extractors.
  - `services/company-extraction/`: Extracts and normalizes startup metadata (name, domain, industry, stage, location).
  - `services/founder-discovery/`: Identifies founders and leadership roles for discovered startups.
  - `services/email-enrichment/`: Finds candidate email addresses for discovered founders.
  - `services/email-verification/`: Validates email deliverability and records verification status and confidence.
  - `services/matching/`: Computes compatibility scores and match reasons between a user's `profiles` record and `founders`.
  - `services/email-generation/`: Generates personalized `email_drafts` grounded in user profile, startup context, and match reasons.
  - `services/connectors/`: Adapters for permitted public startup data sources (`wikidata`, `yc_oss`, `github`) with Zod response validation, timeouts, and rate-limit handling.
- **`types/`**: Shared TypeScript definitions, including `types/database.types.ts` which mirrors the PostgreSQL schema in `supabase/migrations/`.
- **`supabase/migrations/`**: Versioned PostgreSQL migrations defining tables, constraints, indexes, triggers, and Row Level Security policies.

---

## 2. Database Schema & Relationships

The schema in `supabase/migrations/20261205000000_initial_schema.sql` defines 9 tables in `public`:

1. **`profiles`** (`id` PK -> `auth.users.id` ON DELETE CASCADE)
   - Stores one profile per authenticated user (`full_name`, `education` JSONB, `experience` JSONB, `skills` TEXT[], `interests` TEXT[], `resume_url`).
2. **`startups`** (`id` PK)
   - Catalog of discovered companies (`name`, `website`, `description`, `industry`, `location`, `funding_stage`, `source_status`).
   - Deduplicated via a partial unique index on `public.normalize_domain(website)` when `website` is non-empty.
3. **`founders`** (`id` PK, `startup_id` FK -> `startups.id` ON DELETE CASCADE)
   - One startup can have multiple founders.
   - Deduplicated within a startup via unique indexes on `(startup_id, lower(btrim(full_name)))` and `(startup_id, normalized linkedin_url)`.
4. **`founder_emails`** (`id` PK, `founder_id` FK -> `founders.id` ON DELETE CASCADE)
   - One founder can have multiple email addresses.
   - A `BEFORE INSERT OR UPDATE` trigger (`normalize_founder_email`) lowercases and trims `email` before uniqueness checks (`UNIQUE (founder_id, email)` and `founder_emails_founder_lower_email_uidx`).
5. **`data_sources`** (`id` PK)
   - Stores provenance (`entity_type`, `entity_id`, `source_name`, `source_url`, `collected_at`).
   - **Polymorphic reference design**: `entity_id` is polymorphic across `entity_type IN ('startup', 'founder', 'founder_email')`, so PostgreSQL cannot enforce a single foreign key constraint on `entity_id`. A `BEFORE INSERT OR UPDATE` trigger (`validate_data_source_entity_before_write`) validates that `(entity_type, entity_id)` points to an existing row in `startups`, `founders`, or `founder_emails`, and service-role writers must also validate target entities before logging provenance.
6. **`discovery_jobs`** (`id` PK, `user_id` FK -> `auth.users.id` ON DELETE CASCADE)
   - Tracks user-initiated discovery runs (`job_type`, `status`, `filters` JSONB, `records_found`, `error_message`, `created_at`, `completed_at`).
7. **`matches`** (`id` PK, `user_id` FK -> `auth.users.id` ON DELETE CASCADE, `founder_id` FK -> `founders.id` ON DELETE CASCADE)
   - Enforces one match per user-founder pair via `UNIQUE (user_id, founder_id)`.
8. **`email_drafts`** (`id` PK, `user_id` FK -> `auth.users.id` ON DELETE CASCADE, `founder_id` FK -> `founders.id` ON DELETE CASCADE)
   - Stores personalized outreach drafts (`subject`, `body`, `status`).
9. **`outreach`** (`id` PK, `user_id` FK -> `auth.users.id` ON DELETE CASCADE, `founder_id` FK -> `founders.id` ON DELETE CASCADE, composite FK `(email_draft_id, user_id, founder_id)` -> `email_drafts(id, user_id, founder_id)` ON DELETE RESTRICT)
   - Tracks outreach execution (`status`, `sent_at`, `follow_up_at`). The composite foreign key guarantees an outreach record cannot reference an email draft belonging to a different user or founder, while `ON DELETE RESTRICT` preserves outreach audit integrity.

---

## 3. Row Level Security (RLS) & Service-Role Security Model

RLS is enabled on all 9 tables, and `anon` has no access policies.

| Table | `authenticated` Read | `authenticated` Write | `service_role` |
| --- | --- | --- | --- |
| `profiles` | Own row (`auth.uid() = id`) | Own row (`auth.uid() = id`) | Full access |
| `startups` | All rows | Denied | Full access (catalog ingestion) |
| `founders` | All rows | Denied | Full access (catalog ingestion) |
| `founder_emails` | Only if `EXISTS` a row in `matches` for `(auth.uid(), founder_id)` | Denied | Full access (enrichment/verification) |
| `data_sources` | All rows | Denied | Full access (provenance logging) |
| `discovery_jobs` | Own rows (`auth.uid() = user_id`) | Own rows (`auth.uid() = user_id`) | Full access |
| `matches` | Own rows (`auth.uid() = user_id`) | Denied | Full access (server-side matching) |
| `email_drafts` | Own rows (`auth.uid() = user_id`) | Own rows (`auth.uid() = user_id`) | Full access |
| `outreach` | Own rows (`auth.uid() = user_id`) | Own rows (`auth.uid() = user_id`) | Full access |

### Non-Recursive Policy Design
`founder_emails` checks `public.matches` (`m.founder_id = founder_emails.founder_id AND m.user_id = auth.uid()`). `matches` only checks `auth.uid() = user_id` and never queries `founder_emails`, avoiding any recursive RLS evaluation.

### Service-Role Boundary
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS and **must never** be exposed to browser code or prefixed with `NEXT_PUBLIC_`.
- Operations requiring the service role:
  - Inserting/updating `startups`, `founders`, `founder_emails`, and `data_sources` from background workers or trusted server-only jobs.
  - Generating and writing `matches` from the server-side matching service (`services/matching/`) so users cannot forge matches to unlock `founder_emails`.
  - Updating `discovery_jobs` status/results from asynchronous backend workers.

---

## 4. Future End-to-End Pipeline Flow

1. **Profile Setup**: An authenticated user creates/updates their `profiles` record (skills, interests, education, experience, resume).
2. **Startup Discovery (`services/discovery`, `services/connectors`, `services/company-extraction`)**: A `discovery_jobs` record is created. Connectors fetch candidate startups, extractors normalize fields, and a service-role worker upserts `startups` (deduplicated by normalized domain) and logs `data_sources`.
3. **Founder Discovery (`services/founder-discovery`)**: Founders are extracted for each startup and persisted to `founders` with `data_sources` provenance.
4. **Email Enrichment & Verification (`services/email-enrichment`, `services/email-verification`)**: Candidate emails are discovered, normalized, verified, and stored in `founder_emails` via the service role.
5. **Matching (`services/matching`)**: The user's profile is scored against founders and startups, writing `matches` with `match_score` and `match_reasons`. Creating a match unlocks `SELECT` access to that founder's `founder_emails` under RLS.
6. **Email Generation & Outreach (`services/email-generation`)**: Personalized `email_drafts` are generated for matched founders, reviewed by the user, and tracked in `outreach` upon sending and follow-up.
