-- Reachly Milestone 1: Initial Database Schema, Constraints, Indexes, and RLS Policies
-- Target: PostgreSQL / Supabase

-- Ensure pgcrypto is available for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- Helper Functions
-- ============================================================================

-- Automatically update updated_at timestamps on row modification
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Normalize website URLs to a canonical lowercase domain for startup deduplication.
-- Example: 'https://www.Example.COM/about?ref=1' -> 'example.com'
CREATE OR REPLACE FUNCTION public.normalize_domain(url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT NULLIF(
    lower(
      regexp_replace(
        regexp_replace(
          regexp_replace(btrim(url), '^https?://(www\.)?', '', 'i'),
          '^www\.',
          '',
          'i'
        ),
        '[/?#].*$',
        ''
      )
    ),
    ''
  );
$$;

-- Normalize email addresses before persistence and uniqueness checks
CREATE OR REPLACE FUNCTION public.normalize_founder_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.email = lower(btrim(NEW.email));
  IF NEW.email = '' THEN
    RAISE EXCEPTION 'founder_emails.email cannot be empty';
  END IF;
  RETURN NEW;
END;
$$;

-- Validate polymorphic data_sources references before insert/update.
-- Because entity_id is polymorphic across startups, founders, and founder_emails,
-- a single SQL foreign key cannot enforce referential integrity; this trigger
-- guarantees that (entity_type, entity_id) points to an existing target row.
CREATE OR REPLACE FUNCTION public.validate_data_source_entity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.entity_type = 'startup' THEN
    IF NOT EXISTS (SELECT 1 FROM public.startups WHERE id = NEW.entity_id) THEN
      RAISE EXCEPTION 'Invalid data_sources reference: startup % does not exist', NEW.entity_id;
    END IF;
  ELSIF NEW.entity_type = 'founder' THEN
    IF NOT EXISTS (SELECT 1 FROM public.founders WHERE id = NEW.entity_id) THEN
      RAISE EXCEPTION 'Invalid data_sources reference: founder % does not exist', NEW.entity_id;
    END IF;
  ELSIF NEW.entity_type = 'founder_email' THEN
    IF NOT EXISTS (SELECT 1 FROM public.founder_emails WHERE id = NEW.entity_id) THEN
      RAISE EXCEPTION 'Invalid data_sources reference: founder_email % does not exist', NEW.entity_id;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported data_sources.entity_type: %', NEW.entity_type;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- Table 1: profiles
-- One profile per authenticated user.
-- ============================================================================

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  education JSONB NOT NULL DEFAULT '[]'::jsonb,
  experience JSONB NOT NULL DEFAULT '[]'::jsonb,
  skills TEXT[] NOT NULL DEFAULT '{}'::text[],
  interests TEXT[] NOT NULL DEFAULT '{}'::text[],
  resume_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Table 2: startups
-- Catalog of discovered startups. Modified only via trusted service-role jobs.
-- ============================================================================

CREATE TABLE public.startups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  website TEXT,
  description TEXT,
  industry TEXT,
  location TEXT,
  funding_stage TEXT,
  source_status TEXT NOT NULL DEFAULT 'discovered',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Prevent duplicate startup records by normalized website/domain when website is provided
CREATE UNIQUE INDEX startups_normalized_domain_uidx
  ON public.startups (public.normalize_domain(website))
  WHERE website IS NOT NULL AND btrim(website) <> '';

CREATE INDEX idx_startups_name ON public.startups (lower(name));
CREATE INDEX idx_startups_industry ON public.startups (industry);
CREATE INDEX idx_startups_funding_stage ON public.startups (funding_stage);

CREATE TRIGGER set_startups_updated_at
  BEFORE UPDATE ON public.startups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Table 3: founders
-- Catalog of startup founders. Modified only via trusted service-role jobs.
-- ============================================================================

CREATE TABLE public.founders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  designation TEXT,
  linkedin_url TEXT,
  startup_id UUID NOT NULL REFERENCES public.startups(id) ON DELETE CASCADE,
  source_confidence NUMERIC CHECK (source_confidence IS NULL OR (source_confidence >= 0 AND source_confidence <= 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Prevent duplicate founders within the same startup
CREATE UNIQUE INDEX founders_startup_name_uidx
  ON public.founders (startup_id, lower(btrim(full_name)));

CREATE UNIQUE INDEX founders_startup_linkedin_uidx
  ON public.founders (startup_id, lower(btrim(regexp_replace(linkedin_url, '/+$', ''))))
  WHERE linkedin_url IS NOT NULL AND btrim(linkedin_url) <> '';

CREATE INDEX idx_founders_startup_id ON public.founders (startup_id);

CREATE TRIGGER set_founders_updated_at
  BEFORE UPDATE ON public.founders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Table 4: founder_emails
-- Discovered/verified founder email addresses.
-- Readable only by authenticated users who have a match for the founder.
-- ============================================================================

CREATE TABLE public.founder_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id UUID NOT NULL REFERENCES public.founders(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  discovery_source TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  verification_date TIMESTAMPTZ,
  confidence NUMERIC CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT founder_emails_founder_email_unique UNIQUE (founder_id, email)
);

-- Enforce normalized email uniqueness even for direct index lookups
CREATE UNIQUE INDEX founder_emails_founder_lower_email_uidx
  ON public.founder_emails (founder_id, lower(btrim(email)));

CREATE INDEX idx_founder_emails_founder_id ON public.founder_emails (founder_id);
CREATE INDEX idx_founder_emails_verification_status ON public.founder_emails (verification_status);

CREATE TRIGGER normalize_founder_email_before_write
  BEFORE INSERT OR UPDATE ON public.founder_emails
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_founder_email();

-- ============================================================================
-- Table 5: data_sources
-- Polymorphic provenance log for discovered companies, founders, and emails.
-- Note: entity_id is polymorphic and cannot use a single SQL foreign key.
-- Referential integrity on write is enforced by validate_data_source_entity_before_write,
-- and service-role writers should still validate target entities before logging.
-- ============================================================================

CREATE TABLE public.data_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('startup', 'founder', 'founder_email')),
  entity_id UUID NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  collected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_data_sources_entity ON public.data_sources (entity_type, entity_id);
CREATE INDEX idx_data_sources_collected_at ON public.data_sources (collected_at DESC);

CREATE TRIGGER validate_data_source_entity_before_write
  BEFORE INSERT OR UPDATE ON public.data_sources
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_data_source_entity();

-- ============================================================================
-- Table 6: discovery_jobs
-- Tracks user-initiated discovery pipeline jobs.
-- ============================================================================

CREATE TABLE public.discovery_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  records_found INTEGER NOT NULL DEFAULT 0 CHECK (records_found >= 0),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_discovery_jobs_user_id ON public.discovery_jobs (user_id);
CREATE INDEX idx_discovery_jobs_status ON public.discovery_jobs (status);
CREATE INDEX idx_discovery_jobs_created_at ON public.discovery_jobs (created_at DESC);

-- ============================================================================
-- Table 7: matches
-- One match per user-founder combination.
-- ============================================================================

CREATE TABLE public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES public.founders(id) ON DELETE CASCADE,
  match_score NUMERIC NOT NULL DEFAULT 0 CHECK (match_score >= 0),
  match_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT matches_user_founder_unique UNIQUE (user_id, founder_id)
);

CREATE INDEX idx_matches_user_id ON public.matches (user_id);
CREATE INDEX idx_matches_founder_id ON public.matches (founder_id);
CREATE INDEX idx_matches_user_score ON public.matches (user_id, match_score DESC);

-- ============================================================================
-- Table 8: email_drafts
-- Personalized outreach drafts owned by a user for a founder.
-- ============================================================================

CREATE TABLE public.email_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES public.founders(id) ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'archived', 'sent')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  -- Supports composite FK from outreach so an outreach row cannot reference
  -- another user's or another founder's draft.
  CONSTRAINT email_drafts_id_user_founder_unique UNIQUE (id, user_id, founder_id)
);

CREATE INDEX idx_email_drafts_user_id ON public.email_drafts (user_id);
CREATE INDEX idx_email_drafts_founder_id ON public.email_drafts (founder_id);
CREATE INDEX idx_email_drafts_status ON public.email_drafts (status);

CREATE TRIGGER set_email_drafts_updated_at
  BEFORE UPDATE ON public.email_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Table 9: outreach
-- Outreach execution and follow-up tracking per user, founder, and draft.
-- ============================================================================

CREATE TABLE public.outreach (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  founder_id UUID NOT NULL REFERENCES public.founders(id) ON DELETE CASCADE,
  email_draft_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'replied', 'bounced', 'cancelled')),
  sent_at TIMESTAMPTZ,
  follow_up_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT outreach_email_draft_user_founder_fkey
    FOREIGN KEY (email_draft_id, user_id, founder_id)
    REFERENCES public.email_drafts(id, user_id, founder_id)
    ON DELETE RESTRICT
);

CREATE INDEX idx_outreach_user_id ON public.outreach (user_id);
CREATE INDEX idx_outreach_founder_id ON public.outreach (founder_id);
CREATE INDEX idx_outreach_email_draft_id ON public.outreach (email_draft_id);
CREATE INDEX idx_outreach_status ON public.outreach (status);
CREATE INDEX idx_outreach_follow_up_at ON public.outreach (follow_up_at) WHERE follow_up_at IS NOT NULL;

-- ============================================================================
-- Row Level Security (RLS) & Privilege Hardening
-- ============================================================================

-- Defense-in-depth: revoke all anon access across all tables, and revoke
-- write privileges for authenticated users on service-role-managed tables
-- (catalog, provenance, and server-generated matches).
REVOKE ALL ON public.profiles, public.discovery_jobs, public.email_drafts, public.outreach FROM anon;

REVOKE ALL ON public.startups FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.startups FROM authenticated;

REVOKE ALL ON public.founders FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.founders FROM authenticated;

REVOKE ALL ON public.founder_emails FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.founder_emails FROM authenticated;

REVOKE ALL ON public.data_sources FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.data_sources FROM authenticated;

REVOKE ALL ON public.matches FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.matches FROM authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.startups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.founder_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discovery_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach ENABLE ROW LEVEL SECURITY;

-- 1. profiles: users can only read and modify their own profile
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_delete_own"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (auth.uid() = id);

-- 2. startups: authenticated users can read catalog; writes require service_role
CREATE POLICY "startups_select_authenticated"
  ON public.startups FOR SELECT
  TO authenticated
  USING (true);

-- 3. founders: authenticated users can read catalog; writes require service_role
CREATE POLICY "founders_select_authenticated"
  ON public.founders FOR SELECT
  TO authenticated
  USING (true);

-- 4. founder_emails: readable only if the user has a match for that founder; writes require service_role
CREATE POLICY "founder_emails_select_matched"
  ON public.founder_emails FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.matches m
      WHERE m.founder_id = founder_emails.founder_id
        AND m.user_id = auth.uid()
    )
  );

-- 5. data_sources: authenticated users can read provenance; writes require service_role
CREATE POLICY "data_sources_select_authenticated"
  ON public.data_sources FOR SELECT
  TO authenticated
  USING (true);

-- 6. discovery_jobs: users can only access their own discovery jobs
CREATE POLICY "discovery_jobs_select_own"
  ON public.discovery_jobs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "discovery_jobs_insert_own"
  ON public.discovery_jobs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "discovery_jobs_update_own"
  ON public.discovery_jobs FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "discovery_jobs_delete_own"
  ON public.discovery_jobs FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 7. matches: users can only read their own matches; writes require service_role
CREATE POLICY "matches_select_own"
  ON public.matches FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 8. email_drafts: users can only access their own drafts
CREATE POLICY "email_drafts_select_own"
  ON public.email_drafts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "email_drafts_insert_own"
  ON public.email_drafts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "email_drafts_update_own"
  ON public.email_drafts FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "email_drafts_delete_own"
  ON public.email_drafts FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 9. outreach: users can only access their own outreach records
CREATE POLICY "outreach_select_own"
  ON public.outreach FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "outreach_insert_own"
  ON public.outreach FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "outreach_update_own"
  ON public.outreach FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "outreach_delete_own"
  ON public.outreach FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
