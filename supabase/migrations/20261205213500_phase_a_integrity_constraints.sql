-- Reachly Phase A: Integrity Constraints for Provenance & Website-less Startups
-- Does NOT modify the initial migration (20261205000000_initial_schema.sql).
-- Do NOT silently delete or merge conflicting existing rows; pre-checks abort
-- with a descriptive error if duplicates are found.

-- ============================================================================
-- Helper Function: normalize_startup_text
-- Mirrors TypeScript normalizeWhitespace(val)?.toLowerCase() for SQL indexes.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.normalize_startup_text(val TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(lower(regexp_replace(btrim(val), '\s+', ' ', 'g')), '');
$$;

-- ============================================================================
-- 1. Pre-check & Unique Index: data_sources provenance deduplication
-- ============================================================================

DO $$
DECLARE
  duplicate_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO duplicate_count
  FROM (
    SELECT entity_type, entity_id, source_name, COALESCE(source_url, '') AS norm_url
    FROM public.data_sources
    GROUP BY entity_type, entity_id, source_name, COALESCE(source_url, '')
    HAVING COUNT(*) > 1
  ) dupes;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION
      'Cannot create data_sources_unique_provenance_uidx: found % duplicate (entity_type, entity_id, source_name, source_url) group(s). Inspect and resolve duplicates in public.data_sources before re-running this migration.',
      duplicate_count;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS data_sources_unique_provenance_uidx
  ON public.data_sources (entity_type, entity_id, source_name, COALESCE(source_url, ''));

-- ============================================================================
-- 2. Pre-check & Unique Index: website-less startup deduplication
-- ============================================================================

DO $$
DECLARE
  duplicate_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO duplicate_count
  FROM (
    SELECT
      public.normalize_startup_text(name) AS norm_name,
      COALESCE(public.normalize_startup_text(location), '') AS norm_location
    FROM public.startups
    WHERE website IS NULL OR btrim(website) = ''
    GROUP BY
      public.normalize_startup_text(name),
      COALESCE(public.normalize_startup_text(location), '')
    HAVING COUNT(*) > 1
  ) dupes;

  IF duplicate_count > 0 THEN
    RAISE EXCEPTION
      'Cannot create startups_no_website_name_location_uidx: found % duplicate website-less startup (name, location) group(s). Inspect and resolve duplicates in public.startups before re-running this migration.',
      duplicate_count;
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS startups_no_website_name_location_uidx
  ON public.startups (
    public.normalize_startup_text(name),
    COALESCE(public.normalize_startup_text(location), '')
  )
  WHERE website IS NULL OR btrim(website) = '';
