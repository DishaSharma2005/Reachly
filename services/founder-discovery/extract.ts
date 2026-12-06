import * as cheerio from "cheerio";
import { normalizeDomain, normalizeWhitespace } from "@/services/company-extraction/normalize";
import { parseDuckDuckGoHtml } from "@/services/connectors/web-search";
import {
  founderCandidateSchema,
  normalizeLinkedInUrl,
  type ValidatedFounderCandidate,
} from "./schema";

const CANDIDATE_PATHS = ["", "/about", "/about-us", "/team", "/company", "/founders"];
const MAX_PAGES_PER_STARTUP = 5;
const REQUEST_TIMEOUT_MS = 10_000;

const FOUNDER_ROLE_REGEX =
  /\b(co-?founder|founder|chief executive officer|ceo|chief technology officer|cto|chief operating officer|coo|chief product officer|cpo|managing director)\b/i;

const NON_PERSON_WORDS = new Set([
  "about",
  "company",
  "contact",
  "copyright",
  "careers",
  "team",
  "leadership",
  "founders",
  "privacy",
  "policy",
  "terms",
  "service",
  "support",
  "blog",
  "home",
  "menu",
  "login",
  "signup",
  "read",
  "more",
  "learn",
  "view",
  "all",
  "our",
  "the",
  "inc",
  "ltd",
  "pvt",
  "llc",
]);

export interface ExtractFoundersOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface ExtractFoundersResult {
  candidates: ValidatedFounderCandidate[];
  pagesChecked: string[];
  blockedByRobots: boolean;
}

function isSafePublicUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "::1" ||
      host.endsWith(".local") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}

export function parseRobotsDisallowPaths(robotsTxt: string): string[] {
  const lines = robotsTxt.split(/\r?\n/);
  const disallowed: string[] = [];
  let appliesToAll = false;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;

    const lower = line.toLowerCase();
    if (lower.startsWith("user-agent:")) {
      const agent = line.slice("user-agent:".length).trim();
      appliesToAll = agent === "*";
    } else if (appliesToAll && lower.startsWith("disallow:")) {
      const path = line.slice("disallow:".length).trim();
      if (path) disallowed.push(path);
    }
  }

  return disallowed;
}

export function isPathAllowedByRobots(
  pathname: string,
  disallowedPaths: string[]
): boolean {
  for (const rule of disallowedPaths) {
    if (rule === "/") return false;
    if (pathname.startsWith(rule)) return false;
  }
  return true;
}

function isPlausiblePersonName(raw: string): boolean {
  const cleaned = normalizeWhitespace(raw);
  if (!cleaned || cleaned.length < 4 || cleaned.length > 60) {
    return false;
  }
  if (/[0-9@:/\\|]/.test(cleaned)) {
    return false;
  }

  const words = cleaned.split(" ");
  if (words.length < 2 || words.length > 4) {
    return false;
  }

  for (const word of words) {
    if (NON_PERSON_WORDS.has(word.toLowerCase())) {
      return false;
    }
    if (!/^[A-Za-z.'-]+$/.test(word)) {
      return false;
    }
    if (!/^[A-Z]/.test(word)) {
      return false;
    }
  }

  return true;
}

function extractRolePhrase(text: string): string | null {
  const cleaned = normalizeWhitespace(text);
  if (!cleaned || cleaned.length > 100) return null;
  if (!FOUNDER_ROLE_REGEX.test(cleaned)) return null;
  return cleaned;
}

function extractFromJsonLd(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): ValidatedFounderCandidate[] {
  const found: ValidatedFounderCandidate[] = [];

  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text();
    if (!text) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return;
    }

    const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || typeof node !== "object") continue;

      const record = node as Record<string, unknown>;
      if (Array.isArray(record["@graph"])) {
        queue.push(...record["@graph"]);
      }

      const founderProp = record.founder ?? record.founders;
      if (founderProp) {
        const items = Array.isArray(founderProp) ? founderProp : [founderProp];
        for (const item of items) {
          if (item && typeof item === "object") {
            const p = item as Record<string, unknown>;
            const name = typeof p.name === "string" ? p.name : "";
            const jobTitle =
              typeof p.jobTitle === "string" ? p.jobTitle : "Founder";
            const sameAs = Array.isArray(p.sameAs)
              ? p.sameAs.find((s): s is string => typeof s === "string")
              : typeof p.sameAs === "string"
                ? p.sameAs
                : null;

            if (isPlausiblePersonName(name)) {
              const validated = founderCandidateSchema.safeParse({
                full_name: name,
                designation: jobTitle,
                linkedin_url: sameAs,
                source_url: sourceUrl,
                source_confidence: 0.9,
              });
              if (validated.success) found.push(validated.data);
            }
          }
        }
      }

      const typeVal = record["@type"];
      const isPerson =
        typeVal === "Person" ||
        (Array.isArray(typeVal) && typeVal.includes("Person"));
      if (isPerson) {
        const name = typeof record.name === "string" ? record.name : "";
        const jobTitle =
          typeof record.jobTitle === "string" ? record.jobTitle : "";
        const sameAs = Array.isArray(record.sameAs)
          ? record.sameAs.find((s): s is string => typeof s === "string")
          : typeof record.sameAs === "string"
            ? record.sameAs
            : null;

        if (isPlausiblePersonName(name) && FOUNDER_ROLE_REGEX.test(jobTitle)) {
          const validated = founderCandidateSchema.safeParse({
            full_name: name,
            designation: jobTitle,
            linkedin_url: sameAs,
            source_url: sourceUrl,
            source_confidence: 0.9,
          });
          if (validated.success) found.push(validated.data);
        }
      }
    }
  });

  return found;
}

function extractFromHtmlCards(
  $: cheerio.CheerioAPI,
  sourceUrl: string
): ValidatedFounderCandidate[] {
  const found: ValidatedFounderCandidate[] = [];
  const seenNames = new Set<string>();

  $("article, li, div, section").each((_, container) => {
    const $container = $(container);
    const fullText = normalizeWhitespace($container.text());
    if (!fullText || fullText.length > 350 || !FOUNDER_ROLE_REGEX.test(fullText)) {
      return;
    }

    const nameEl = $container
      .find("h2, h3, h4, h5, strong, [class*='name']")
      .first();
    const rawName = nameEl.text();
    if (!isPlausiblePersonName(rawName)) {
      return;
    }

    const normalizedName = normalizeWhitespace(rawName)!;
    const nameKey = normalizedName.toLowerCase();
    if (seenNames.has(nameKey)) {
      return;
    }

    let role: string | null = null;
    $container.find("p, span, div, small, em").each((__, roleEl) => {
      if (role) return;
      const candidateRole = extractRolePhrase($(roleEl).text());
      if (candidateRole && candidateRole.toLowerCase() !== nameKey) {
        role = candidateRole;
      }
    });

    if (!role) {
      return;
    }

    let linkedinUrl: string | null = null;
    $container.find('a[href*="linkedin.com/in/"]').each((__, linkEl) => {
      if (linkedinUrl) return;
      linkedinUrl = normalizeLinkedInUrl($(linkEl).attr("href"));
    });

    const validated = founderCandidateSchema.safeParse({
      full_name: normalizedName,
      designation: role,
      linkedin_url: linkedinUrl,
      source_url: sourceUrl,
      source_confidence: /founder/i.test(role) ? 0.8 : 0.7,
    });

    if (validated.success) {
      seenNames.add(nameKey);
      found.push(validated.data);
    }
  });

  return found;
}

/**
 * Extracts publicly listed founder candidates from an HTML document.
 * Pure helper usable in unit tests without network calls.
 */
export function extractFoundersFromHtml(
  html: string,
  sourceUrl: string
): ValidatedFounderCandidate[] {
  const $ = cheerio.load(html);
  const jsonLdCandidates = extractFromJsonLd($, sourceUrl);
  const cardCandidates = extractFromHtmlCards($, sourceUrl);

  const merged = new Map<string, ValidatedFounderCandidate>();
  for (const candidate of [...jsonLdCandidates, ...cardCandidates]) {
    const key = candidate.full_name.toLowerCase();
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, candidate);
    } else if (!existing.linkedin_url && candidate.linkedin_url) {
      merged.set(key, { ...existing, linkedin_url: candidate.linkedin_url });
    }
  }

  return [...merged.values()];
}

async function fetchTextWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchFn(url, {
      method: "GET",
      headers: {
        Accept: "text/html,text/plain;q=0.9,*/*;q=0.8",
        "User-Agent": "ReachlyFounderDiscovery/1.0",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, text: "" };
    }
    const text = await res.text();
    return { ok: true, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: "" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Discovers publicly listed founders from a startup's official website and
 * standard about/team/company subpages while respecting robots.txt and timeouts.
 */
export async function extractFoundersFromWebsite(
  websiteUrl: string,
  options: ExtractFoundersOptions = {}
): Promise<ExtractFoundersResult> {
  if (!isSafePublicUrl(websiteUrl)) {
    throw new Error("Startup website URL is invalid or not publicly reachable.");
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const baseUrl = new URL(websiteUrl);
  const expectedDomain = normalizeDomain(websiteUrl);

  // Check robots.txt first
  let disallowedPaths: string[] = [];
  const robotsRes = await fetchTextWithTimeout(
    fetchFn,
    `${baseUrl.origin}/robots.txt`,
    Math.min(timeoutMs, 5000)
  );
  if (robotsRes.ok && robotsRes.text) {
    disallowedPaths = parseRobotsDisallowPaths(robotsRes.text);
  }

  if (disallowedPaths.includes("/")) {
    return {
      candidates: [],
      pagesChecked: [],
      blockedByRobots: true,
    };
  }

  const urlsToTry: string[] = [];
  for (const path of CANDIDATE_PATHS) {
    const candidateUrl = path
      ? `${baseUrl.origin}${path}`
      : `${baseUrl.origin}${baseUrl.pathname}`;
    const parsed = new URL(candidateUrl);
    if (normalizeDomain(candidateUrl) !== expectedDomain) continue;
    if (!isPathAllowedByRobots(parsed.pathname, disallowedPaths)) continue;
    if (!urlsToTry.includes(candidateUrl)) {
      urlsToTry.push(candidateUrl);
    }
  }

  const pagesChecked: string[] = [];
  const aggregated = new Map<string, ValidatedFounderCandidate>();

  for (const pageUrl of urlsToTry.slice(0, MAX_PAGES_PER_STARTUP)) {
    pagesChecked.push(pageUrl);
    const res = await fetchTextWithTimeout(fetchFn, pageUrl, timeoutMs);

    // Stop on rate-limit responses instead of hammering the target site
    if (res.status === 429) {
      break;
    }
    if (!res.ok || !res.text) {
      continue;
    }

    const pageCandidates = extractFoundersFromHtml(res.text, pageUrl);
    for (const candidate of pageCandidates) {
      const key = candidate.full_name.toLowerCase();
      if (!aggregated.has(key)) {
        aggregated.set(key, candidate);
      }
    }

    if (aggregated.size > 0 && pageUrl !== baseUrl.origin) {
      break;
    }
  }

  return {
    candidates: [...aggregated.values()],
    pagesChecked,
    blockedByRobots: false,
  };
}

function isLikelyPersonName(name: string): boolean {
  const words = name.trim().split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  for (const word of words) {
    const clean = word.replace(/[^a-zA-Z]/g, "").toLowerCase();
    if (!clean || clean.length < 2 || NON_PERSON_WORDS.has(clean)) {
      return false;
    }
  }
  return true;
}

/**
 * Fallback founder discovery using keyless DuckDuckGo HTML search when a
 * startup's official website yields 0 founders (e.g. JS-only SPAs or missing team pages).
 */
export async function extractFoundersFromWebSearch(
  startupName: string,
  options: ExtractFoundersOptions = {}
): Promise<ExtractFoundersResult> {
  const trimmedName = startupName.trim();
  if (!trimmedName) {
    return { candidates: [], pagesChecked: [], blockedByRobots: false };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const query = `"${trimmedName}" (founder OR co-founder OR CEO)`;
  const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

  const res = await fetchTextWithTimeout(fetchFn, searchUrl, timeoutMs);
  if (!res.ok || !res.text) {
    return { candidates: [], pagesChecked: [searchUrl], blockedByRobots: false };
  }

  const hits = parseDuckDuckGoHtml(res.text);
  const aggregated = new Map<string, ValidatedFounderCandidate>();

  for (const hit of hits.slice(0, 8)) {
    const linkedinUrl = hit.url.includes("linkedin.com/in/")
      ? normalizeLinkedInUrl(hit.url)
      : null;

    // Pattern 1: "Name - Co-Founder & CEO at Startup | LinkedIn"
    const titleMatch = hit.title.match(
      /^([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,3})\s*[-–—|:]\s*(.+?)(?:\s*\|\s*LinkedIn.*)?$/
    );
    if (titleMatch) {
      const candidateName = normalizeWhitespace(titleMatch[1]) ?? "";
      const rolePart = normalizeWhitespace(titleMatch[2]) ?? "";
      if (isLikelyPersonName(candidateName) && FOUNDER_ROLE_REGEX.test(rolePart)) {
        const parsed = founderCandidateSchema.safeParse({
          full_name: candidateName,
          designation: rolePart.slice(0, 120),
          linkedin_url: linkedinUrl,
          source_name: "Web Search (DuckDuckGo)",
          source_url: hit.url,
        });
        if (parsed.success && !aggregated.has(candidateName.toLowerCase())) {
          aggregated.set(candidateName.toLowerCase(), parsed.data);
          continue;
        }
      }
    }

    // Pattern 2: "Name, Founder & CEO" in snippet
    const snippetMatch = hit.snippet.match(
      /\b([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){1,2})\s*,\s*((?:Co-?)?Founder(?:\s*(?:&|and)\s*(?:CEO|CTO|COO|CPO))?|CEO|CTO)\b/i
    );
    if (snippetMatch) {
      const candidateName = normalizeWhitespace(snippetMatch[1]) ?? "";
      const rolePart = normalizeWhitespace(snippetMatch[2]) ?? "";
      if (isLikelyPersonName(candidateName)) {
        const parsed = founderCandidateSchema.safeParse({
          full_name: candidateName,
          designation: rolePart.slice(0, 120),
          linkedin_url: linkedinUrl,
          source_name: "Web Search (DuckDuckGo)",
          source_url: hit.url,
        });
        if (parsed.success && !aggregated.has(candidateName.toLowerCase())) {
          aggregated.set(candidateName.toLowerCase(), parsed.data);
        }
      }
    }
  }

  return {
    candidates: [...aggregated.values()],
    pagesChecked: [searchUrl],
    blockedByRobots: false,
  };
}
