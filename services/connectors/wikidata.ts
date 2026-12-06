import { z } from "zod";
import { validateCsvStartupRecord } from "@/services/company-extraction/schema";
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

const WIKIDATA_SPARQL_ENDPOINT = "https://query.wikidata.org/sparql";
const WIKIDATA_SOURCE_NAME = "Wikidata Query Service";

const sparqlValueSchema = z
  .object({
    value: z.string(),
  })
  .optional();

const wikidataResponseSchema = z.object({
  results: z.object({
    bindings: z.array(
      z.object({
        item: z.object({ value: z.string() }),
        itemLabel: sparqlValueSchema,
        website: sparqlValueSchema,
        itemDescription: sparqlValueSchema,
        industryLabel: sparqlValueSchema,
        hqLabel: sparqlValueSchema,
      })
    ),
  }),
});

function escapeSparqlRegexLiteral(value: string): string {
  return value.replace(/[\\^$.|?*+()[\]{}"]/g, "\\$&");
}

export function buildWikidataSparqlQuery(params: {
  query?: string;
  industry?: string;
  location?: string;
  limit: number;
  page: number;
}): string {
  const offset = (params.page - 1) * params.limit;
  const fetchLimit = params.limit + 1;

  const filters: string[] = [];
  if (params.query) {
    const safe = escapeSparqlRegexLiteral(params.query);
    filters.push(`FILTER(REGEX(?itemLabel, "${safe}", "i"))`);
  }
  if (params.industry) {
    const safe = escapeSparqlRegexLiteral(params.industry);
    filters.push(
      `FILTER(BOUND(?industryLabel) && REGEX(?industryLabel, "${safe}", "i"))`
    );
  }
  if (params.location) {
    const safe = escapeSparqlRegexLiteral(params.location);
    filters.push(`FILTER(BOUND(?hqLabel) && REGEX(?hqLabel, "${safe}", "i"))`);
  }

  // Use a subquery to bound ?item with LIMIT/OFFSET before resolving labels
  // and optional properties, avoiding WDQS full-table scans and 15s timeouts.
  // When text filters are present, apply them directly so LIMIT applies post-filter.
  const hasFilters = filters.length > 0;
  if (hasFilters) {
    return `
SELECT DISTINCT ?item ?itemLabel ?website ?itemDescription ?industryLabel ?hqLabel WHERE {
  VALUES ?entityType { wd:Q129238 wd:Q6881511 wd:Q4830453 }
  ?item wdt:P17 wd:Q668 ;
        wdt:P31 ?entityType ;
        wdt:P856 ?website ;
        wdt:P159 ?hq .
  ?hq wdt:P17 wd:Q668 .
  OPTIONAL { ?item wdt:P452 ?industry . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  ${filters.join("\n  ")}
}
LIMIT ${fetchLimit}
OFFSET ${offset}
`.trim();
  }

  return `
SELECT ?item ?itemLabel ?website ?itemDescription ?industryLabel ?hqLabel WHERE {
  {
    SELECT DISTINCT ?item ?website ?hq WHERE {
      VALUES ?entityType { wd:Q129238 wd:Q6881511 wd:Q4830453 }
      ?item wdt:P17 wd:Q668 ;
            wdt:P31 ?entityType ;
            wdt:P856 ?website ;
            wdt:P159 ?hq .
      ?hq wdt:P17 wd:Q668 .
    }
    LIMIT ${fetchLimit}
    OFFSET ${offset}
  }
  OPTIONAL { ?item wdt:P452 ?industry . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
`.trim();
}

export const wikidataConnector: StartupConnector = {
  id: "wikidata",
  sourceName: WIKIDATA_SOURCE_NAME,
  officialUrl: "https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service",
  rateLimitNote:
    "Max 5 concurrent queries per IP, 60s query timeout, descriptive User-Agent required (CC0 1.0).",

  async fetchStartups(
    rawParams: ConnectorSearchParams,
    options: ConnectorFetchOptions = {}
  ): Promise<ConnectorFetchResult> {
    const params = connectorSearchParamsSchema.parse(rawParams);
    const collectedAt = options.collectedAt ?? new Date().toISOString();
    const sparql = buildWikidataSparqlQuery(params);

    const url = `${WIKIDATA_SPARQL_ENDPOINT}?query=${encodeURIComponent(
      sparql
    )}`;

    const userAgent =
      process.env.WIKIDATA_USER_AGENT ??
      "ReachlyStartupDiscovery/1.0 (+https://github.com/reachly)";

    const { data } = await fetchJsonWithTimeout({
      connectorId: "wikidata",
      url,
      headers: {
        Accept: "application/sparql-results+json",
        "User-Agent": userAgent,
      },
      timeoutMs: options.timeoutMs,
      fetchImpl: options.fetchImpl,
    });

    const parsed = wikidataResponseSchema.safeParse(data);
    if (!parsed.success) {
      throw new ConnectorError({
        message: "Malformed SPARQL JSON response from wikidata.",
        code: "MALFORMED_RESPONSE",
        connectorId: "wikidata",
      });
    }

    const allBindings = parsed.data.results.bindings;
    const hasMore = allBindings.length > params.limit;
    const pageBindings = allBindings.slice(0, params.limit);

    const records: StandardizedStartupCandidate[] = [];
    const rejectedRecords: ConnectorRejectedRecord[] = [];

    pageBindings.forEach((binding, index) => {
      const rawName = binding.itemLabel?.value ?? "";
      const validation = validateCsvStartupRecord({
        name: rawName,
        website: binding.website?.value ?? null,
        description: binding.itemDescription?.value ?? null,
        industry: binding.industryLabel?.value ?? null,
        location: binding.hqLabel?.value ?? null,
        funding_stage: null,
        source_name: WIKIDATA_SOURCE_NAME,
        source_url: binding.item.value,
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
        source_name: validation.data.source_name ?? WIKIDATA_SOURCE_NAME,
        source_url: validation.data.source_url,
        collected_at: collectedAt,
      });
    });

    return {
      connectorId: "wikidata",
      sourceName: WIKIDATA_SOURCE_NAME,
      fetchedCount: pageBindings.length,
      records,
      rejectedRecords,
      hasMore,
      nextPage: hasMore ? params.page + 1 : null,
    };
  },
};
