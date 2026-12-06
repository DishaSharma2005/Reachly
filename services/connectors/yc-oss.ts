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

const YC_OSS_COMPANIES_URL = "https://yc-oss.github.io/api/companies/all.json";
const YC_OSS_SOURCE_NAME = "YC Open Source Directory";

const ycOssCompanySchema = z.object({
  name: z.string().optional().nullable(),
  slug: z.string().optional().nullable(),
  website: z.string().optional().nullable(),
  one_liner: z.string().optional().nullable(),
  long_description: z.string().optional().nullable(),
  industry: z.string().optional().nullable(),
  subindustry: z.string().optional().nullable(),
  all_locations: z.string().optional().nullable(),
  regions: z.array(z.string()).optional().nullable(),
  stage: z.string().optional().nullable(),
  url: z.string().optional().nullable(),
});

const ycOssResponseSchema = z.array(ycOssCompanySchema);

function isIndiaStartup(
  company: z.infer<typeof ycOssCompanySchema>
): boolean {
  const inRegions = (company.regions ?? []).some((region) =>
    region.toLowerCase().includes("india")
  );
  const inLocations = (company.all_locations ?? "")
    .toLowerCase()
    .includes("india");
  return inRegions || inLocations;
}

export const ycOssConnector: StartupConnector = {
  id: "yc_oss",
  sourceName: YC_OSS_SOURCE_NAME,
  officialUrl: "https://github.com/yc-oss/api",
  rateLimitNote:
    "Static JSON hosted on GitHub Pages (MIT-licensed community mirror); avoid excessive polling.",

  async fetchStartups(
    rawParams: ConnectorSearchParams,
    options: ConnectorFetchOptions = {}
  ): Promise<ConnectorFetchResult> {
    const params = connectorSearchParamsSchema.parse(rawParams);
    const collectedAt = options.collectedAt ?? new Date().toISOString();

    const { data } = await fetchJsonWithTimeout({
      connectorId: "yc_oss",
      url: YC_OSS_COMPANIES_URL,
      headers: {
        Accept: "application/json",
        "User-Agent": "ReachlyStartupDiscovery/1.0",
      },
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });

    const parsed = ycOssResponseSchema.safeParse(data);
    if (!parsed.success) {
      throw new ConnectorError({
        message: "Malformed JSON array response from yc_oss.",
        code: "MALFORMED_RESPONSE",
        connectorId: "yc_oss",
      });
    }

    const queryLower = params.query?.toLowerCase();
    const industryLower = params.industry?.toLowerCase();
    const locationLower = params.location?.toLowerCase();

    const filtered = parsed.data.filter((company) => {
      if (!isIndiaStartup(company)) return false;

      if (queryLower) {
        const haystack = [
          company.name ?? "",
          company.one_liner ?? "",
          company.long_description ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(queryLower)) return false;
      }

      if (industryLower) {
        const ind = `${company.industry ?? ""} ${
          company.subindustry ?? ""
        }`.toLowerCase();
        if (!ind.includes(industryLower)) return false;
      }

      if (locationLower) {
        const loc = `${company.all_locations ?? ""} ${(
          company.regions ?? []
        ).join(" ")}`.toLowerCase();
        if (!loc.includes(locationLower)) return false;
      }

      return true;
    });

    const offset = (params.page - 1) * params.limit;
    const pageItems = filtered.slice(offset, offset + params.limit);
    const hasMore = offset + params.limit < filtered.length;

    const records: StandardizedStartupCandidate[] = [];
    const rejectedRecords: ConnectorRejectedRecord[] = [];

    pageItems.forEach((company, index) => {
      const rawName = company.name ?? "";
      const rawWebsite =
        company.website && isValidWebsiteInput(company.website)
          ? company.website
          : null;
      const sourceUrl =
        company.url ??
        (company.slug
          ? `https://www.ycombinator.com/companies/${company.slug}`
          : "");

      const validation = validateCsvStartupRecord({
        name: rawName,
        website: rawWebsite,
        description: company.one_liner || company.long_description || null,
        industry: company.industry || company.subindustry || null,
        location: company.all_locations || null,
        funding_stage: company.stage || null,
        source_name: YC_OSS_SOURCE_NAME,
        source_url: sourceUrl,
      });

      if (!validation.success) {
        rejectedRecords.push({
          rawIndex: index,
          name: rawName.trim() || null,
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
        source_name: validation.data.source_name ?? YC_OSS_SOURCE_NAME,
        source_url: validation.data.source_url,
        collected_at: collectedAt,
      });
    });

    return {
      connectorId: "yc_oss",
      sourceName: YC_OSS_SOURCE_NAME,
      fetchedCount: pageItems.length,
      records,
      rejectedRecords,
      hasMore,
      nextPage: hasMore ? params.page + 1 : null,
    };
  },
};
