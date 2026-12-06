import type { StartupRecordInput } from "./schema";

export interface NormalizedStartupRecord {
  name: string;
  website: string | null;
  normalized_domain: string | null;
  description: string | null;
  industry: string | null;
  location: string | null;
  funding_stage: string | null;
  source_name: string | null;
  source_url: string | null;
}

/**
 * Collapses internal runs of whitespace and trims leading/trailing whitespace.
 * Preserves original character casing so display names remain readable.
 * Returns null for null, undefined, or whitespace-only strings.
 */
export function normalizeWhitespace(
  value: string | null | undefined
): string | null {
  if (value == null) {
    return null;
  }

  const collapsed = value.trim().replace(/\s+/g, " ");
  return collapsed.length > 0 ? collapsed : null;
}

/**
 * Normalizes a website URL or domain to a canonical lowercase domain.
 * Mirrors the PostgreSQL function `public.normalize_domain(url TEXT)`:
 * - trims whitespace
 * - removes `http://` or `https://` and optional `www.`
 * - removes a leading `www.` when no scheme was present
 * - removes paths, trailing slashes, query parameters, and fragments
 * - lowercases the resulting domain
 *
 * Returns null when the website is missing or empty after normalization.
 */
export function normalizeDomain(
  url: string | null | undefined
): string | null {
  if (url == null) {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  const withoutScheme = trimmed.replace(/^https?:\/\/(www\.)?/i, "");
  const withoutWww = withoutScheme.replace(/^www\./i, "");
  const hostOnly = withoutWww.replace(/[/?#].*$/, "").toLowerCase();

  return hostOnly.length > 0 ? hostOnly : null;
}

/**
 * Normalizes a validated website string for storage, ensuring a scheme is
 * present when a bare domain was supplied. Returns null if missing/empty.
 */
export function normalizeWebsiteUrl(
  url: string | null | undefined
): string | null {
  if (url == null) {
    return null;
  }

  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Normalizes a validated startup record for downstream deduplication and storage.
 */
export function normalizeStartupRecord(
  input: StartupRecordInput
): NormalizedStartupRecord {
  const name = normalizeWhitespace(input.name);
  if (!name) {
    throw new Error("Startup name cannot be empty after normalization.");
  }

  const website = normalizeWebsiteUrl(input.website);
  const normalized_domain = normalizeDomain(input.website);

  return {
    name,
    website,
    normalized_domain,
    description: normalizeWhitespace(input.description),
    industry: normalizeWhitespace(input.industry),
    location: normalizeWhitespace(input.location),
    funding_stage: normalizeWhitespace(input.funding_stage),
    source_name: normalizeWhitespace(input.source_name),
    source_url: normalizeWhitespace(input.source_url),
  };
}
