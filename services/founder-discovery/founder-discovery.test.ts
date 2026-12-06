import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Database } from "@/types/database.types";
import type { FounderPersistenceClient } from "./persist-core";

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
const {
  extractFoundersFromHtml,
  extractFoundersFromWebsite,
  isPathAllowedByRobots,
  parseRobotsDisallowPaths,
} = require("./extract.ts") as typeof import("./extract");
const { upsertFounderWithClient } =
  require("./persist-core.ts") as typeof import("./persist-core");
const { discoverFoundersForStartupWithClient, FounderDiscoveryError } =
  require("./discover-core.ts") as typeof import("./discover-core");

type StartupRow = Database["public"]["Tables"]["startups"]["Row"];
type FounderRow = Database["public"]["Tables"]["founders"]["Row"];
type DataSourceRow = Database["public"]["Tables"]["data_sources"]["Row"];

interface MockState {
  startups: StartupRow[];
  founders: FounderRow[];
  dataSources: DataSourceRow[];
  simulateFounder23505?: FounderRow;
}

function createMockDb(state: MockState): FounderPersistenceClient {
  let idCounter = 1;

  const from = (table: string) => {
    if (table === "startups") {
      return {
        select: () => ({
          eq: (_col: string, id: string) => ({
            maybeSingle: async () => ({
              data: state.startups.find((s) => s.id === id) ?? null,
              error: null,
            }),
          }),
        }),
      };
    }

    if (table === "founders") {
      return {
        select: () => ({
          eq: async (_col: string, startupId: string) => ({
            data: state.founders.filter((f) => f.startup_id === startupId),
            error: null,
          }),
        }),
        insert: (payload: Partial<FounderRow>) => ({
          select: () => ({
            single: async () => {
              if (state.simulateFounder23505) {
                state.founders.push(state.simulateFounder23505);
                state.simulateFounder23505 = undefined;
                return {
                  data: null,
                  error: { code: "23505", message: "duplicate founder" },
                };
              }
              const row: FounderRow = {
                id: `founder-${idCounter++}`,
                full_name: payload.full_name ?? "",
                designation: payload.designation ?? null,
                linkedin_url: payload.linkedin_url ?? null,
                startup_id: payload.startup_id ?? "",
                source_confidence: payload.source_confidence ?? null,
                created_at: "2026-12-05T00:00:00.000Z",
                updated_at: "2026-12-05T00:00:00.000Z",
              };
              state.founders.push(row);
              return { data: row, error: null };
            },
          }),
        }),
        update: (updates: Partial<FounderRow>) => ({
          eq: (_col: string, id: string) => ({
            select: () => ({
              single: async () => {
                const target = state.founders.find((f) => f.id === id);
                if (target) Object.assign(target, updates);
                return { data: target ?? null, error: null };
              },
            }),
          }),
        }),
      };
    }

    if (table === "data_sources") {
      return {
        select: () => {
          const filters: Array<(row: DataSourceRow) => boolean> = [];
          const query = {
            eq: (col: string, val: unknown) => {
              filters.push((r) => r[col as keyof DataSourceRow] === val);
              return query;
            },
            is: (col: string, val: unknown) => {
              filters.push((r) => r[col as keyof DataSourceRow] === val);
              return query;
            },
            limit: async (n: number) => ({
              data: state.dataSources
                .filter((r) => filters.every((fn) => fn(r)))
                .slice(0, n),
              error: null,
            }),
          };
          return query;
        },
        insert: async (payload: Partial<DataSourceRow>) => {
          state.dataSources.push({
            id: `ds-${idCounter++}`,
            entity_type:
              (payload.entity_type as DataSourceRow["entity_type"]) ??
              "founder",
            entity_id: payload.entity_id ?? "",
            source_name: payload.source_name ?? "",
            source_url: payload.source_url ?? null,
            collected_at: payload.collected_at ?? "2026-12-05T00:00:00.000Z",
          });
          return { error: null };
        },
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  };

  return { from } as unknown as FounderPersistenceClient;
}

describe("extractFoundersFromHtml", () => {
  it("extracts founders from JSON-LD and HTML team cards with normalized LinkedIn URLs", () => {
    const html = `
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Organization",
              "founder": [
                {
                  "@type": "Person",
                  "name": "Asha Mehta",
                  "jobTitle": "Co-Founder & CEO",
                  "sameAs": "https://in.linkedin.com/in/asha-mehta/?trk=public"
                }
              ]
            }
          </script>
        </head>
        <body>
          <section class="team">
            <div class="team-card">
              <h3>Rohan Kulkarni</h3>
              <p>Co-Founder &amp; CTO</p>
              <a href="https://www.linkedin.com/in/rohan-kulkarni/">LinkedIn</a>
            </div>
            <div class="team-card">
              <h3>Privacy Policy</h3>
              <p>Terms of Service</p>
            </div>
          </section>
        </body>
      </html>
    `;

    const candidates = extractFoundersFromHtml(html, "https://example.in/team");
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].full_name, "Asha Mehta");
    assert.equal(
      candidates[0].linkedin_url,
      "https://www.linkedin.com/in/asha-mehta"
    );
    assert.equal(candidates[1].full_name, "Rohan Kulkarni");
    assert.equal(
      candidates[1].linkedin_url,
      "https://www.linkedin.com/in/rohan-kulkarni"
    );
  });
});

describe("robots.txt handling", () => {
  it("parses Disallow rules and blocks disallowed paths", async () => {
    const disallowed = parseRobotsDisallowPaths(
      "User-agent: *\nDisallow: /team\nDisallow: /private/"
    );
    assert.equal(isPathAllowedByRobots("/about", disallowed), true);
    assert.equal(isPathAllowedByRobots("/team", disallowed), false);

    const result = await extractFoundersFromWebsite("https://example.in", {
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.endsWith("/robots.txt")) {
          return new Response("User-agent: *\nDisallow: /\n", { status: 200 });
        }
        throw new Error("Should not fetch pages when Disallow: /");
      },
    });

    assert.equal(result.blockedByRobots, true);
    assert.equal(result.candidates.length, 0);
  });
});

describe("upsertFounderWithClient & discoverFoundersForStartupWithClient", () => {
  it("deduplicates founders, enriches missing fields, and handles 23505 conflicts", async () => {
    const state: MockState = {
      startups: [],
      founders: [],
      dataSources: [],
      simulateFounder23505: {
        id: "existing-founder",
        full_name: "Asha Mehta",
        designation: "Co-Founder",
        linkedin_url: null,
        startup_id: "startup-1",
        source_confidence: 0.7,
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
    };
    const db = createMockDb(state);

    const res = await upsertFounderWithClient(db, "startup-1", {
      full_name: "Asha Mehta",
      designation: "CEO",
      linkedin_url: "https://www.linkedin.com/in/asha-mehta",
      source_url: "https://example.in/about",
      source_confidence: 0.9,
    });

    assert.equal(res.action, "updated");
    // Existing designation ("Co-Founder") is preserved; missing linkedin_url is enriched
    assert.equal(res.founder.designation, "Co-Founder");
    assert.equal(
      res.founder.linkedin_url,
      "https://www.linkedin.com/in/asha-mehta"
    );
    assert.equal(res.provenanceAdded, true);
    assert.equal(state.dataSources[0].entity_type, "founder");
  });

  it("discovers founders from mocked website and handles not_found and missing website", async () => {
    const state: MockState = {
      startups: [
        {
          id: "startup-with-web",
          name: "Sample Co",
          website: "https://sample.in",
          description: null,
          industry: null,
          location: null,
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "startup-no-web",
          name: "No Web Co",
          website: null,
          description: null,
          industry: null,
          location: null,
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      founders: [],
      dataSources: [],
    };
    const db = createMockDb(state);

    const found = await discoverFoundersForStartupWithClient(
      db,
      "startup-with-web",
      {
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.endsWith("/about")) {
            return new Response(
              `<div class="team"><h4>Priya Nair</h4><span>Founder &amp; CEO</span></div>`,
              { status: 200 }
            );
          }
          return new Response("Not found", { status: 404 });
        },
      }
    );

    assert.equal(found.status, "found");
    assert.equal(found.inserted, 1);
    assert.equal(found.founders[0].full_name, "Priya Nair");
    assert.equal(state.dataSources.length, 1);

    const notFound = await discoverFoundersForStartupWithClient(
      db,
      "startup-with-web",
      {
        fetchImpl: async () => new Response("<html><body>Hello</body></html>", { status: 200 }),
      }
    );
    assert.equal(notFound.status, "not_found");

    await assert.rejects(
      () => discoverFoundersForStartupWithClient(db, "startup-no-web"),
      (err: unknown) =>
        err instanceof FounderDiscoveryError && err.statusCode === 422
    );
  });

  it("falls back to DuckDuckGo web search when website yields zero founders", async () => {
    const state: MockState = {
      startups: [
        {
          id: "startup-spa",
          name: "FinFlow",
          website: "https://finflow.in",
          description: null,
          industry: null,
          location: null,
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      founders: [],
      dataSources: [],
    };
    const db = createMockDb(state);

    const result = await discoverFoundersForStartupWithClient(
      db,
      "startup-spa",
      {
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.includes("html.duckduckgo.com")) {
            return new Response(
              `<html><body>
                <div class="result">
                  <a class="result__a" href="https://www.linkedin.com/in/vikram-rao">Vikram Rao - Co-Founder &amp; CEO at FinFlow | LinkedIn</a>
                  <a class="result__snippet">Building B2B treasury infrastructure in Bengaluru.</a>
                </div>
              </body></html>`,
              { status: 200, headers: { "content-type": "text/html" } }
            );
          }
          return new Response("<html><body><div id='root'></div></body></html>", {
            status: 200,
          });
        },
      }
    );

    assert.equal(result.status, "found");
    assert.equal(result.inserted, 1);
    assert.equal(result.founders[0].full_name, "Vikram Rao");
    assert.equal(
      result.founders[0].linkedin_url,
      "https://www.linkedin.com/in/vikram-rao"
    );
    assert.equal(state.dataSources[0].source_name, "Web Search (DuckDuckGo)");
  });
});
