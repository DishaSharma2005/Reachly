import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

type ResolveHook = (
  specifier: string,
  context: { parentURL?: string },
  nextResolve: (specifier: string, context: { parentURL?: string }) => unknown
) => unknown;

(
  nodeModule as unknown as {
    registerHooks?: (hooks: { resolve: ResolveHook }) => void;
  }
).registerHooks?.({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") ||
        specifier.startsWith("../") ||
        specifier.startsWith("@/")) &&
      !specifier.endsWith(".ts") &&
      context.parentURL
    ) {
      const targetUrl = specifier.startsWith("@/")
        ? new URL(`../../${specifier.slice(2)}.ts`, context.parentURL)
        : new URL(`${specifier}.ts`, context.parentURL);
      const candidate = fileURLToPath(targetUrl);
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = nodeModule.createRequire(import.meta.url);
const { ConnectorError } = require("./types.ts") as typeof import("./types");
const { wikidataConnector, buildWikidataSparqlQuery } =
  require("./wikidata.ts") as typeof import("./wikidata");
const { ycOssConnector } = require("./yc-oss.ts") as typeof import("./yc-oss");
const { githubConnector, buildGitHubSearchQuery } =
  require("./github.ts") as typeof import("./github");
const { webSearchConnector, parseShowHnTitle } =
  require("./web-search.ts") as typeof import("./web-search");
const { getConnector, isSupportedConnectorId, listConnectors } =
  require("./registry.ts") as typeof import("./registry");

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("connector registry", () => {
  it("lists and resolves all supported connectors", () => {
    assert.equal(isSupportedConnectorId("web_search"), true);
    assert.equal(isSupportedConnectorId("wikidata"), true);
    assert.equal(isSupportedConnectorId("yc_oss"), true);
    assert.equal(isSupportedConnectorId("github"), true);
    assert.equal(isSupportedConnectorId("unknown_source"), false);
    assert.equal(listConnectors().length, 4);
    assert.equal(getConnector("wikidata").id, "wikidata");
  });
});

describe("wikidataConnector", () => {
  it("parses SPARQL bindings, handles pagination, and rejects invalid rows", async () => {
    const mockFetch: typeof fetch = async () =>
      jsonResponse({
        results: {
          bindings: [
            {
              item: { value: "http://www.wikidata.org/entity/Q1001" },
              itemLabel: { value: "Sample India Co" },
              website: { value: "https://sample-india.in" },
              itemDescription: { value: "Software company" },
              industryLabel: { value: "SaaS" },
              hqLabel: { value: "Bengaluru" },
            },
            {
              // Missing optional fields -> still valid
              item: { value: "https://www.wikidata.org/entity/Q1002" },
              itemLabel: { value: "Minimal Org" },
            },
            {
              // Extra item (limit=2) -> indicates hasMore=true
              item: { value: "https://www.wikidata.org/entity/Q1003" },
              itemLabel: { value: "Third Org" },
            },
          ],
        },
      });

    const result = await wikidataConnector.fetchStartups(
      { limit: 2, page: 1 },
      { fetchImpl: mockFetch, collectedAt: "2026-12-05T10:00:00.000Z" }
    );

    assert.equal(result.connectorId, "wikidata");
    assert.equal(result.fetchedCount, 2);
    assert.equal(result.records.length, 2);
    assert.equal(result.rejectedRecords.length, 0);
    assert.equal(result.hasMore, true);
    assert.equal(result.nextPage, 2);
    assert.equal(result.records[1].website, null);
    assert.equal(result.records[1].funding_stage, null);
  });

  it("rejects records with missing name or invalid source_url", async () => {
    const mockFetch: typeof fetch = async () =>
      jsonResponse({
        results: {
          bindings: [
            {
              item: { value: "ftp://invalid-source" },
              itemLabel: { value: "Bad Source Org" },
            },
            {
              item: { value: "https://www.wikidata.org/entity/Q1005" },
              itemLabel: { value: "   " },
            },
          ],
        },
      });

    const result = await wikidataConnector.fetchStartups(
      { limit: 10, page: 1 },
      { fetchImpl: mockFetch }
    );

    assert.equal(result.records.length, 0);
    assert.equal(result.rejectedRecords.length, 2);
  });

  it("builds bounded subquery SPARQL without transitive P279* path", () => {
    const sparql = buildWikidataSparqlQuery({ limit: 5, page: 1 });
    assert.equal(sparql.includes("P279*"), false);
    assert.equal(sparql.includes("wdt:P159 ?hq"), true);
    assert.equal(sparql.includes("LIMIT 6"), true);
  });

  it("handles HTTP 429 rate limits, invalid JSON, network failures, and timeouts", async () => {
    await assert.rejects(
      () =>
        wikidataConnector.fetchStartups(
          { limit: 5, page: 1 },
          {
            fetchImpl: async () =>
              new Response("Too Many Requests", {
                status: 429,
                headers: { "Retry-After": "42" },
              }),
          }
        ),
      (err: unknown) =>
        err instanceof ConnectorError &&
        err.code === "RATE_LIMITED" &&
        err.retryAfterSeconds === 42
    );

    await assert.rejects(
      () =>
        wikidataConnector.fetchStartups(
          { limit: 5, page: 1 },
          { fetchImpl: async () => new Response("not json", { status: 200 }) }
        ),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "INVALID_JSON"
    );

    await assert.rejects(
      () =>
        wikidataConnector.fetchStartups(
          { limit: 5, page: 1 },
          {
            fetchImpl: async () => {
              throw new Error("ECONNREFUSED");
            },
          }
        ),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "NETWORK_ERROR"
    );

    await assert.rejects(
      () =>
        wikidataConnector.fetchStartups(
          { limit: 5, page: 1 },
          {
            fetchImpl: async () => {
              const abortErr = new Error("The operation was aborted");
              abortErr.name = "AbortError";
              throw abortErr;
            },
          }
        ),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "TIMEOUT"
    );
  });
});

describe("ycOssConnector", () => {
  it("filters Indian startups, paginates, and rejects records without valid source URLs", async () => {
    const mockFetch: typeof fetch = async () =>
      jsonResponse([
        {
          name: "US Startup",
          regions: ["United States of America"],
          all_locations: "San Francisco, CA",
          url: "https://www.ycombinator.com/companies/us-startup",
        },
        {
          name: "India Co One",
          regions: ["India"],
          all_locations: "Bengaluru, India",
          website: "https://india-one.in",
          one_liner: "B2B tools",
          industry: "B2B",
          stage: "Growth",
          url: "https://www.ycombinator.com/companies/india-co-one",
        },
        {
          name: "India Co Two",
          regions: ["South Asia"],
          all_locations: "Mumbai, India",
          website: "not-a-valid-website",
          url: "",
          slug: "",
        },
      ]);

    const page1 = await ycOssConnector.fetchStartups(
      { limit: 1, page: 1 },
      { fetchImpl: mockFetch, collectedAt: "2026-12-05T10:00:00.000Z" }
    );
    assert.equal(page1.fetchedCount, 1);
    assert.equal(page1.records.length, 1);
    assert.equal(page1.records[0].name, "India Co One");
    assert.equal(page1.hasMore, true);
    assert.equal(page1.nextPage, 2);

    const page2 = await ycOssConnector.fetchStartups(
      { limit: 1, page: 2 },
      { fetchImpl: mockFetch }
    );
    assert.equal(page2.fetchedCount, 1);
    assert.equal(page2.records.length, 0);
    assert.equal(page2.rejectedRecords.length, 1);
    assert.equal(page2.hasMore, false);
  });

  it("throws MALFORMED_RESPONSE when payload is not an array", async () => {
    await assert.rejects(
      () =>
        ycOssConnector.fetchStartups(
          { limit: 5, page: 1 },
          { fetchImpl: async () => jsonResponse({ unexpected: true }) }
        ),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "MALFORMED_RESPONSE"
    );
  });
});

describe("githubConnector", () => {
  it("accepts Organization repos with valid homepage, rejects personal/missing-homepage repos, and handles 403 rate limits", async () => {
    const searchQuery = buildGitHubSearchQuery({ query: "fintech" });
    assert.equal(searchQuery.includes("-topic:awesome-list"), true);
    assert.equal(searchQuery.includes("fork:false"), true);

    const mockFetch: typeof fetch = async () =>
      jsonResponse({
        total_count: 15,
        items: [
          {
            name: "open-platform",
            html_url: "https://github.com/sample-org/open-platform",
            description: "Developer infrastructure",
            homepage: "https://sample-org.in",
            topics: ["india", "startup", "devtools"],
            owner: { login: "sample-org", type: "Organization" },
          },
          {
            name: "awesome-india-list",
            html_url: "https://github.com/user-1/awesome-india-list",
            description: "Curated list",
            homepage: "",
            topics: ["india"],
            owner: { login: "user-1", type: "User" },
          },
          {
            name: "org-without-homepage",
            html_url: "https://github.com/other-org/no-home",
            description: "Internal tool",
            homepage: null,
            topics: ["india"],
            owner: { login: "other-org", type: "Organization" },
          },
        ],
      });

    const result = await githubConnector.fetchStartups(
      { limit: 10, page: 1 },
      { fetchImpl: mockFetch }
    );
    assert.equal(result.fetchedCount, 3);
    assert.equal(result.records.length, 1);
    assert.equal(result.rejectedRecords.length, 2);
    assert.equal(result.records[0].name, "sample-org");
    assert.equal(result.records[0].industry, "devtools");
    assert.equal(result.rejectedRecords[0].errors[0]?.field, "owner.type");
    assert.equal(result.rejectedRecords[1].errors[0]?.field, "homepage");
    assert.equal(result.hasMore, true);
    assert.equal(result.nextPage, 2);

    await assert.rejects(
      () =>
        githubConnector.fetchStartups(
          { limit: 10, page: 1 },
          {
            fetchImpl: async () =>
              new Response("Forbidden", {
                status: 403,
                headers: {
                  "x-ratelimit-remaining": "0",
                  "x-ratelimit-reset": String(
                    Math.floor(Date.now() / 1000) + 60
                  ),
                },
              }),
          }
        ),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "RATE_LIMITED"
    );
  });
});

describe("webSearchConnector (HN Show HN)", () => {
  it("parses Show HN titles and maps official website and HN source_url", async () => {
    const parsedTitle = parseShowHnTitle(
      "Show HN: Cheq UPI – India's first UPI payments app"
    );
    assert.equal(parsedTitle.name, "Cheq UPI");
    assert.equal(
      parsedTitle.description,
      "India's first UPI payments app"
    );

    const result = await webSearchConnector.fetchStartups(
      { query: "UPI", location: "India", limit: 5, page: 1 },
      {
        fetchImpl: async () =>
          jsonResponse({
            hits: [
              {
                objectID: "37568746",
                title: "Show HN: Cheq UPI – India's first UPI payments app",
                url: "https://www.chequpi.com/",
              },
            ],
            nbPages: 3,
            page: 0,
          }),
      }
    );

    assert.equal(result.connectorId, "web_search");
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0].name, "Cheq UPI");
    assert.equal(result.records[0].website, "https://www.chequpi.com/");
    assert.equal(
      result.records[0].source_url,
      "https://news.ycombinator.com/item?id=37568746"
    );
    assert.equal(result.hasMore, true);
    assert.equal(result.nextPage, 2);

    await assert.rejects(
      () =>
        webSearchConnector.fetchStartups(
          { query: "AI", limit: 5 },
          {
            fetchImpl: async () =>
              new Response("Too Many Requests", {
                status: 429,
                headers: { "retry-after": "30" },
              }),
          }
        ),
      (err: unknown) =>
        err instanceof ConnectorError &&
        err.code === "RATE_LIMITED" &&
        err.retryAfterSeconds === 30
    );
  });
});
