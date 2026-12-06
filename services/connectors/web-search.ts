import { z } from "zod";
import { normalizeWhitespace } from "@/services/company-extraction/normalize";
import {
  isValidWebsiteInput,
  validateCsvStartupRecord,
} from "@/services/company-extraction/schema";
import { fetchJsonWithTimeout } from "./http";
import {
  ConnectorError,
  connectorSearchParamsSchema,
  type ConnectorFetchOptions,
  type ConnectorFetchResult,
  type ConnectorRejectedRecord,
  type ConnectorSearchParams,
  type StandardizedStartupCandidate,
  type StartupConnector,
} from "./types";

const HN_ALGOLIA_SEARCH_URL = "https://hn.algolia.com/api/v1/search";
const WEB_SEARCH_SOURCE_NAME = "Hacker News (Show HN)";

const hnHitSchema = z.object({
  objectID: z.string(),
  title: z.string().optional().nullable(),
  url: z.string().optional().nullable(),
  story_text: z.string().optional().nullable(),
});

const hnSearchResponseSchema = z.object({
  hits: z.array(hnHitSchema),
  nbPages: z.number().int().nonnegative().optional(),
  page: z.number().int().nonnegative().optional(),
});

export interface DuckDuckGoSearchHit {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Unwraps DuckDuckGo `/l/?uddg=...` redirect links into direct target URLs.
 */
export function unwrapDuckDuckGoUrl(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith("//")) {
      return `https:${trimmed}`;
    }
    if (trimmed.startsWith("/l/?") || trimmed.includes("duckduckgo.com/l/?")) {
      const parsed = new URL(
        trimmed.startsWith("/") ? `https://duckduckgo.com${trimmed}` : trimmed
      );
      const uddg = parsed.searchParams.get("uddg");
      if (uddg && /^https?:\/\//i.test(uddg)) {
        return uddg;
      }
      return null;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Parses DuckDuckGo HTML results (used by founder-discovery fallback).
 */
export function parseDuckDuckGoHtml(html: string): DuckDuckGoSearchHit[] {
  const hits: DuckDuckGoSearchHit[] = [];
  const blockRegex =
    /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>)?/gi;

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null) {
    const resolvedUrl = unwrapDuckDuckGoUrl(match[1] ?? "");
    const title = normalizeWhitespace((match[2] ?? "").replace(/<[^>]+>/g, ""));
    const snippet =
      normalizeWhitespace((match[3] ?? "").replace(/<[^>]+>/g, "")) ?? "";
    if (resolvedUrl && title) {
      hits.push({ title, url: resolvedUrl, snippet });
    }
  }

  return hits;
}

export function buildHnSearchQuery(params: {
  query?: string;
  industry?: string;
  location?: string;
}): string {
  const parts: string[] = [];
  if (params.query?.trim()) parts.push(params.query.trim());
  if (params.industry?.trim()) parts.push(params.industry.trim());
  if (params.location?.trim()) {
    parts.push(params.location.trim());
  } else if (parts.length === 0) {
    parts.push("India");
  }
  return parts.join(" ");
}

export function parseShowHnTitle(rawTitle: string): {
  name: string;
  description: string | null;
} {
  const cleaned = normalizeWhitespace(
    rawTitle.replace(/^(Show|Launch)\s+HN:\s*/i, "")
  );
  if (!cleaned) {
    return { name: "", description: null };
  }

  const sepMatch = cleaned.match(/\s[–—-]\s|:\s+/);
  if (sepMatch && sepMatch.index !== undefined && sepMatch.index > 0) {
    const name = cleaned.slice(0, sepMatch.index).trim();
    const desc = cleaned.slice(sepMatch.index + sepMatch[0].length).trim();
    return {
      name: name.slice(0, 120),
      description: desc ? desc.slice(0, 400) : null,
    };
  }

  return {
    name: cleaned.slice(0, 120),
    description: null,
  };
}

export const webSearchConnector: StartupConnector = {
  id: "web_search",
  sourceName: WEB_SEARCH_SOURCE_NAME,
  officialUrl: "https://hn.algolia.com/api",
  rateLimitNote:
    "Keyless public Hacker News Algolia Search API (tags=show_hn); respect reasonable request rates.",

  async fetchStartups(
    rawParams: ConnectorSearchParams,
    options: ConnectorFetchOptions = {}
  ): Promise<ConnectorFetchResult> {
    const params = connectorSearchParamsSchema.parse(rawParams);
    const collectedAt = options.collectedAt ?? new Date().toISOString();
    const searchQuery = buildHnSearchQuery(params);

    const url = `${HN_ALGOLIA_SEARCH_URL}?query=${encodeURIComponent(
      searchQuery
    )}&tags=show_hn&hitsPerPage=${params.limit}&page=${params.page - 1}`;

    const { data } = await fetchJsonWithTimeout({
      connectorId: "web_search",
      url,
      headers: {
        Accept: "application/json",
        "User-Agent": "ReachlyStartupDiscovery/1.0",
      },
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });

    const parsed = hnSearchResponseSchema.safeParse(data);
    if (!parsed.success) {
      throw new ConnectorError({
        message: "Malformed JSON response from Hacker News Algolia API.",
        code: "MALFORMED_RESPONSE",
        connectorId: "web_search",
      });
    }

    const hits = parsed.data.hits;
    const totalPages = parsed.data.nbPages ?? 1;
    const hasMore = params.page < totalPages;

    const records: StandardizedStartupCandidate[] = [];
    const rejectedRecords: ConnectorRejectedRecord[] = [];

    hits.forEach((hit, index) => {
      const { name, description } = parseShowHnTitle(hit.title ?? "");
      const rawWebsite =
        hit.url && isValidWebsiteInput(hit.url) ? hit.url : null;
      const sourceUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;

      const validation = validateCsvStartupRecord({
        name,
        website: rawWebsite,
        description,
        industry: params.industry?.trim() || null,
        location: params.location?.trim() || null,
        funding_stage: null,
        source_name: WEB_SEARCH_SOURCE_NAME,
        source_url: sourceUrl,
      });

      if (!validation.success) {
        rejectedRecords.push({
          rawIndex: index,
          name: name || null,
          errors: validation.errors,
        });
        return;
      }

      records.push({
        name: validation.data.name,
        website: validation.data.website,
        description: validation.data.description,
        industry: validation.data.industry,
        location: validation.data.location,
        funding_stage: validation.data.funding_stage,
        source_name: validation.data.source_name ?? WEB_SEARCH_SOURCE_NAME,
        source_url: validation.data.source_url,
        collected_at: collectedAt,
      });
    });

    return {
      connectorId: "web_search",
      sourceName: WEB_SEARCH_SOURCE_NAME,
      fetchedCount: hits.length,
      records,
      rejectedRecords,
      hasMore,
      nextPage: hasMore ? params.page + 1 : null,
    };
  },
};
