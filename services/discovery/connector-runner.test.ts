import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Database } from "@/types/database.types";
import type { ConnectorDiscoveryClient } from "./connector-runner-core";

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
const { runConnectorDiscoveryJobWithClient } =
  require("./connector-runner-core.ts") as typeof import("./connector-runner-core");
const { ConnectorError } =
  require("../connectors/types.ts") as typeof import("../connectors/types");

type StartupRow = Database["public"]["Tables"]["startups"]["Row"];
type DataSourceRow = Database["public"]["Tables"]["data_sources"]["Row"];
type DiscoveryJobRow = Database["public"]["Tables"]["discovery_jobs"]["Row"];

interface MockState {
  startups: StartupRow[];
  dataSources: DataSourceRow[];
  jobs: DiscoveryJobRow[];
  simulateStartup23505?: StartupRow;
}

function createMockDb(state: MockState): ConnectorDiscoveryClient {
  let idCounter = 1;

  const from = (table: string) => {
    if (table === "startups") {
      return {
        select: () => {
          const filters: Array<(row: StartupRow) => boolean> = [];
          const query = {
            not: (col: string, op: string, val: unknown) => {
              if (col === "website" && op === "is" && val === null) {
                filters.push((r) => r.website !== null);
              }
              return query;
            },
            ilike: (col: string, pattern: string) => {
              const regex = new RegExp(
                "^" +
                  pattern
                    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
                    .replace(/%/g, ".*") +
                  "$",
                "i"
              );
              filters.push((r) => {
                const value = r[col as keyof StartupRow];
                return typeof value === "string" && regex.test(value);
              });
              return query;
            },
            then: (
              resolve: (val: { data: StartupRow[]; error: null }) => void
            ) => {
              resolve({
                data: state.startups.filter((r) => filters.every((fn) => fn(r))),
                error: null,
              });
            },
          };
          return query;
        },
        insert: (payload: Partial<StartupRow>) => ({
          select: () => ({
            single: async () => {
              if (state.simulateStartup23505) {
                state.startups.push(state.simulateStartup23505);
                state.simulateStartup23505 = undefined;
                return {
                  data: null,
                  error: { code: "23505", message: "duplicate key" },
                };
              }
              const row: StartupRow = {
                id: `startup-${idCounter++}`,
                name: payload.name ?? "",
                website: payload.website ?? null,
                description: payload.description ?? null,
                industry: payload.industry ?? null,
                location: payload.location ?? null,
                funding_stage: payload.funding_stage ?? null,
                source_status: payload.source_status ?? "discovered",
                created_at: "2026-12-05T00:00:00.000Z",
                updated_at: "2026-12-05T00:00:00.000Z",
              };
              state.startups.push(row);
              return { data: row, error: null };
            },
          }),
        }),
        update: (updates: Partial<StartupRow>) => ({
          eq: async (_col: string, id: string) => {
            const target = state.startups.find((s) => s.id === id);
            if (target) Object.assign(target, updates);
            return { error: null };
          },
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
              "startup",
            entity_id: payload.entity_id ?? "",
            source_name: payload.source_name ?? "",
            source_url: payload.source_url ?? null,
            collected_at: payload.collected_at ?? "2026-12-05T00:00:00.000Z",
          });
          return { error: null };
        },
      };
    }

    if (table === "discovery_jobs") {
      return {
        insert: (payload: Partial<DiscoveryJobRow>) => ({
          select: () => ({
            single: async () => {
              const job: DiscoveryJobRow = {
                id: `job-${idCounter++}`,
                user_id: payload.user_id ?? "",
                job_type: payload.job_type ?? "",
                status: payload.status ?? "pending",
                filters: payload.filters ?? {},
                records_found: payload.records_found ?? 0,
                error_message: payload.error_message ?? null,
                created_at: "2026-12-05T00:00:00.000Z",
                completed_at: payload.completed_at ?? null,
              };
              state.jobs.push(job);
              return { data: { id: job.id }, error: null };
            },
          }),
        }),
        update: (updates: Partial<DiscoveryJobRow>) => ({
          eq: async (_col: string, id: string) => {
            const job = state.jobs.find((j) => j.id === id);
            if (job) Object.assign(job, updates);
            return { error: null };
          },
        }),
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  };

  return { from } as unknown as ConnectorDiscoveryClient;
}

describe("runConnectorDiscoveryJobWithClient", () => {
  it("deduplicates, enriches existing startups, logs provenance, and records partial errors", async () => {
    const state: MockState = {
      startups: [
        {
          id: "existing-1",
          name: "Existing India Co",
          website: "https://existing.in",
          description: null,
          industry: "FinTech",
          location: "Bengaluru",
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      dataSources: [],
      jobs: [],
    };
    const db = createMockDb(state);

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            name: "Existing India Co",
            regions: ["India"],
            all_locations: "Bengaluru, India",
            website: "https://www.existing.in/about",
            one_liner: "Enriched YC summary",
            industry: "Other",
            stage: "Seed",
            url: "https://www.ycombinator.com/companies/existing-india-co",
          },
          {
            name: "Brand New Co",
            regions: ["India"],
            all_locations: "Mumbai, India",
            website: "https://brandnew.in",
            one_liner: "New platform",
            industry: "SaaS",
            url: "https://www.ycombinator.com/companies/brand-new-co",
          },
          {
            // Missing valid source URL -> rejected by connector
            name: "Invalid Source Co",
            regions: ["India"],
            all_locations: "Delhi, India",
            url: "",
            slug: "",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const result = await runConnectorDiscoveryJobWithClient(db, {
      userId: "user-1",
      connectorId: "yc_oss",
      params: { limit: 10, page: 1 },
      fetchOptions: { fetchImpl: mockFetch },
    });

    assert.equal(result.status, "completed");
    assert.equal(result.totalFetched, 3);
    assert.equal(result.validRecords, 2);
    assert.equal(result.inserted, 1);
    assert.equal(result.updated, 1);
    assert.equal(result.failed, 1);
    assert.equal(result.errors.length, 1);
    assert.equal(state.startups.length, 2);
    // Existing non-empty industry ("FinTech") is preserved, missing description & funding_stage enriched
    assert.equal(state.startups[0].industry, "FinTech");
    assert.equal(state.startups[0].description, "Enriched YC summary");
    assert.equal(state.startups[0].funding_stage, "Seed");
    assert.equal(state.dataSources.length, 2);
    assert.equal(state.jobs[0].status, "completed");
    assert.equal(state.jobs[0].records_found, 2);
  });

  it("handles 23505 unique constraint conflict during connector persistence", async () => {
    const state: MockState = {
      startups: [],
      dataSources: [],
      jobs: [],
      simulateStartup23505: {
        id: "winner-1",
        name: "Race Co",
        website: "https://race.in",
        description: null,
        industry: null,
        location: "Pune",
        funding_stage: null,
        source_status: "discovered",
        created_at: "2026-12-05T00:00:00.000Z",
        updated_at: "2026-12-05T00:00:00.000Z",
      },
    };
    const db = createMockDb(state);

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          results: {
            bindings: [
              {
                item: { value: "https://www.wikidata.org/entity/Q999" },
                itemLabel: { value: "Race Co" },
                website: { value: "https://www.race.in/" },
                industryLabel: { value: "AI" },
              },
            ],
          },
        }),
        { status: 200 }
      );

    const result = await runConnectorDiscoveryJobWithClient(db, {
      userId: "user-1",
      connectorId: "wikidata",
      params: { limit: 5, page: 1 },
      fetchOptions: { fetchImpl: mockFetch },
    });

    assert.equal(result.updated, 1);
    assert.equal(state.startups[0].industry, "AI");
    assert.equal(state.dataSources.length, 1);
  });

  it("marks discovery_jobs failed when connector throws ConnectorError", async () => {
    const state: MockState = { startups: [], dataSources: [], jobs: [] };
    const db = createMockDb(state);

    await assert.rejects(
      () =>
        runConnectorDiscoveryJobWithClient(db, {
          userId: "user-1",
          connectorId: "github",
          params: { limit: 5, page: 1 },
          fetchOptions: {
            fetchImpl: async () =>
              new Response("Rate limit", {
                status: 429,
                headers: { "Retry-After": "30" },
              }),
          },
        }),
      (err: unknown) =>
        err instanceof ConnectorError && err.code === "RATE_LIMITED"
    );

    assert.equal(state.jobs[0].status, "failed");
    assert.ok(state.jobs[0].completed_at);
  });
});
