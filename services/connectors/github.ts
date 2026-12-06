import { z } from "zod";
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

const GITHUB_SEARCH_REPOS_URL = "https://api.github.com/search/repositories";
const GITHUB_SOURCE_NAME = "GitHub Public Repositories";

const githubRepoSchema = z.object({
  name: z.string().optional().nullable(),
  html_url: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  homepage: z.string().optional().nullable(),
  topics: z.array(z.string()).optional().nullable(),
  owner: z
    .object({
      login: z.string().optional().nullable(),
      type: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

const githubSearchResponseSchema = z.object({
  total_count: z.number().int().nonnegative(),
  items: z.array(githubRepoSchema),
});

export function buildGitHubSearchQuery(params: {
  query?: string;
  industry?: string;
  location?: string;
}): string {
  const parts: string[] = [
    "topic:india",
    "is:public",
    "fork:false",
    "archived:false",
    "-topic:awesome-list",
    "-topic:awesome",
    "-awesome",
  ];

  if (params.query) {
    parts.push(params.query);
  }

  if (params.industry) {
    parts.push(params.industry);
  }
  if (params.location) {
    parts.push(params.location);
  }

  return parts.join(" ");
}

export const githubConnector: StartupConnector = {
  id: "github",
  sourceName: GITHUB_SOURCE_NAME,
  officialUrl: "https://docs.github.com/en/rest/search/search",
  rateLimitNote:
    "10 requests/min unauthenticated (30 requests/min with optional GITHUB_TOKEN); max 1,000 results per query.",

  async fetchStartups(
    rawParams: ConnectorSearchParams,
    options: ConnectorFetchOptions = {}
  ): Promise<ConnectorFetchResult> {
    const params = connectorSearchParamsSchema.parse(rawParams);
    const collectedAt = options.collectedAt ?? new Date().toISOString();

    const searchQuery = buildGitHubSearchQuery(params);
    const url = `${GITHUB_SEARCH_REPOS_URL}?q=${encodeURIComponent(
      searchQuery
    )}&sort=stars&order=desc&per_page=${params.limit}&page=${params.page}`;

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "ReachlyStartupDiscovery/1.0",
    };

    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    const { data } = await fetchJsonWithTimeout({
      connectorId: "github",
      url,
      headers,
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });

    const parsed = githubSearchResponseSchema.safeParse(data);
    if (!parsed.success) {
      throw new ConnectorError({
        message: "Malformed search JSON response from github.",
        code: "MALFORMED_RESPONSE",
        connectorId: "github",
      });
    }

    const items = parsed.data.items;
    const effectiveTotal = Math.min(parsed.data.total_count, 1000);
    const hasMore = params.page * params.limit < effectiveTotal;

    const records: StandardizedStartupCandidate[] = [];
    const rejectedRecords: ConnectorRejectedRecord[] = [];

    items.forEach((repo, index) => {
      const isOrganization = repo.owner?.type === "Organization";
      const orgOrRepoName =
        isOrganization && repo.owner?.login
          ? repo.owner.login
          : (repo.name ?? "");

      const rawWebsite =
        repo.homepage && isValidWebsiteInput(repo.homepage)
          ? repo.homepage
          : null;

      // Require Organization ownership and a valid homepage to filter out
      // personal awesome-lists, scripts, and community repositories.
      if (!isOrganization || !rawWebsite) {
        const reasons = [];
        if (!isOrganization) {
          reasons.push({
            field: "owner.type",
            message:
              "Rejected non-organization GitHub repository (likely personal repo or list).",
          });
        }
        if (!rawWebsite) {
          reasons.push({
            field: "homepage",
            message:
              "Rejected GitHub repository without a valid company homepage URL.",
          });
        }
        rejectedRecords.push({
          rawIndex: index,
          name: orgOrRepoName.trim() || null,
          errors: reasons,
        });
        return;
      }

      const primaryTopic =
        repo.topics?.find(
          (t) =>
            t.toLowerCase() !== "india" &&
            t.toLowerCase() !== "startup" &&
            t.toLowerCase() !== "startups"
        ) ?? null;

      const validation = validateCsvStartupRecord({
        name: orgOrRepoName,
        website: rawWebsite,
        description: repo.description ?? null,
        industry: primaryTopic,
        location: null,
        funding_stage: null,
        source_name: GITHUB_SOURCE_NAME,
        source_url: repo.html_url ?? "",
      });

      if (!validation.success) {
        rejectedRecords.push({
          rawIndex: index,
          name: orgOrRepoName.trim() || null,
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
        source_name: validation.data.source_name ?? GITHUB_SOURCE_NAME,
        source_url: validation.data.source_url,
        collected_at: collectedAt,
      });
    });

    return {
      connectorId: "github",
      sourceName: GITHUB_SOURCE_NAME,
      fetchedCount: items.length,
      records,
      rejectedRecords,
      hasMore,
      nextPage: hasMore ? params.page + 1 : null,
    };
  },
};
