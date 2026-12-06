import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Database } from "@/types/database.types";
import type { StartupPersistenceClient } from "./deduplicate-core";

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
      specifier.startsWith("./") &&
      !specifier.endsWith(".ts") &&
      context.parentURL
    ) {
      const candidate = fileURLToPath(
        new URL(`${specifier}.ts`, context.parentURL)
      );
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = nodeModule.createRequire(import.meta.url);
const { upsertStartupWithClient } = require("./deduplicate-core.ts") as typeof import("./deduplicate-core");
const { normalizeDomain, normalizeStartupRecord } = require("./normalize.ts") as typeof import("./normalize");
const { recordProvenanceWithClient } = require("./provenance.ts") as typeof import("./provenance");

type StartupRow = Database["public"]["Tables"]["startups"]["Row"];
type DataSourceRow = Database["public"]["Tables"]["data_sources"]["Row"];

interface MockDbState {
  startups: StartupRow[];
  dataSources: DataSourceRow[];
  simulateUniqueViolationOnInsert?: StartupRow;
  simulateProvenanceUniqueViolation?: boolean;
}

function createMockClient(state: MockDbState): StartupPersistenceClient {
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
              const matched = state.startups.filter((r) =>
                filters.every((fn) => fn(r))
              );
              resolve({ data: matched, error: null });
            },
          };
          return query;
        },
        insert: (payload: Partial<StartupRow>) => ({
          select: () => ({
            single: async () => {
              if (state.simulateUniqueViolationOnInsert) {
                state.startups.push(state.simulateUniqueViolationOnInsert);
                state.simulateUniqueViolationOnInsert = undefined;
                return {
                  data: null,
                  error: { code: "23505", message: "duplicate key value" },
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
            if (target) {
              Object.assign(target, updates);
            }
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
            limit: async (n: number) => {
              const matched = state.dataSources
                .filter((r) => filters.every((fn) => fn(r)))
                .slice(0, n);
              return { data: matched, error: null };
            },
          };
          return query;
        },
        insert: async (payload: Partial<DataSourceRow>) => {
          if (state.simulateProvenanceUniqueViolation) {
            state.simulateProvenanceUniqueViolation = false;
            return {
              error: { code: "23505", message: "duplicate provenance" },
            };
          }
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

    throw new Error(`Unexpected table: ${table}`);
  };

  return { from } as unknown as StartupPersistenceClient;
}

describe("upsertStartupWithClient", () => {
  it("inserts a new startup and records provenance", async () => {
    const state: MockDbState = { startups: [], dataSources: [] };
    const client = createMockClient(state);

    const record = normalizeStartupRecord({
      name: "Sample   Tech",
      website: "https://www.sample-tech.in/about",
      industry: "SaaS",
      location: "Bengaluru",
      source_name: "Public Directory",
      source_url: "https://dir.example.org/sample-tech",
    });

    const result = await upsertStartupWithClient(client, record, {
      collectedAt: "2026-12-05T10:00:00.000Z",
    });

    assert.equal(result.action, "inserted");
    assert.equal(result.provenanceAdded, true);
    assert.equal(state.startups.length, 1);
    assert.equal(
      normalizeDomain(state.startups[0].website),
      "sample-tech.in"
    );
    assert.equal(state.dataSources.length, 1);
    assert.equal(state.dataSources[0].entity_id, result.startupId);
  });

  it("matches by normalized domain and only enriches missing fields", async () => {
    const state: MockDbState = {
      startups: [
        {
          id: "existing-1",
          name: "Existing Display Name",
          website: "http://example-co.in/",
          description: "Original description",
          industry: null,
          location: "Mumbai",
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      dataSources: [],
    };
    const client = createMockClient(state);

    const record = normalizeStartupRecord({
      name: "Different Name",
      website: "https://www.EXAMPLE-CO.in/careers?utm=1#top",
      description: "New lower quality description",
      industry: "FinTech",
      location: "Delhi",
      funding_stage: "Seed",
      source_name: "Directory B",
      source_url: "https://dir-b.example.org/item",
    });

    const result = await upsertStartupWithClient(client, record);

    assert.equal(result.action, "updated");
    assert.deepEqual(result.updatedFields, ["industry", "funding_stage"]);
    assert.equal(state.startups[0].name, "Existing Display Name");
    assert.equal(state.startups[0].description, "Original description");
    assert.equal(state.startups[0].location, "Mumbai");
    assert.equal(state.startups[0].industry, "FinTech");
    assert.equal(state.startups[0].funding_stage, "Seed");
  });

  it("uses normalized name and location fallback when website is missing", async () => {
    const state: MockDbState = {
      startups: [
        {
          id: "no-web-1",
          name: "Alpha   Labs",
          website: null,
          description: null,
          industry: "AI",
          location: "Pune",
          funding_stage: null,
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      dataSources: [],
    };
    const client = createMockClient(state);

    // Same name + same location -> matches and enriches
    const sameCity = normalizeStartupRecord({
      name: "alpha labs",
      location: "  pune ",
      funding_stage: "Pre-Seed",
    });
    const res1 = await upsertStartupWithClient(client, sameCity);
    assert.equal(res1.action, "updated");
    assert.equal(res1.startupId, "no-web-1");
    assert.equal(state.startups.length, 1);

    // Same name + different location -> treated as distinct startup
    const otherCity = normalizeStartupRecord({
      name: "Alpha Labs",
      location: "Hyderabad",
    });
    const res2 = await upsertStartupWithClient(client, otherCity);
    assert.equal(res2.action, "inserted");
    assert.equal(state.startups.length, 2);
  });

  it("prevents duplicate data_sources provenance entries and returns skipped when unchanged", async () => {
    const state: MockDbState = {
      startups: [
        {
          id: "existing-2",
          name: "Beta Corp",
          website: "https://beta.in",
          description: "Already complete",
          industry: "HealthTech",
          location: "Chennai",
          funding_stage: "Series A",
          source_status: "discovered",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      dataSources: [
        {
          id: "ds-existing",
          entity_type: "startup",
          entity_id: "existing-2",
          source_name: "Public Feed",
          source_url: "https://feed.example.org/beta",
          collected_at: "2026-12-01T00:00:00.000Z",
        },
      ],
    };
    const client = createMockClient(state);

    const duplicate = normalizeStartupRecord({
      name: "Beta Corp",
      website: "https://www.beta.in/",
      source_name: "Public Feed",
      source_url: "https://feed.example.org/beta",
    });

    const res1 = await upsertStartupWithClient(client, duplicate);
    assert.equal(res1.action, "skipped");
    assert.equal(res1.provenanceAdded, false);
    assert.equal(state.dataSources.length, 1);

    const newSource = normalizeStartupRecord({
      name: "Beta Corp",
      website: "https://www.beta.in/",
      source_name: "Other Feed",
      source_url: "https://other.example.org/beta",
    });
    const res2 = await upsertStartupWithClient(client, newSource);
    assert.equal(res2.action, "skipped");
    assert.equal(res2.provenanceAdded, true);
    assert.equal(state.dataSources.length, 2);
  });

  it("recovers safely from PostgreSQL 23505 unique violation on concurrent insert", async () => {
    const concurrentWinner: StartupRow = {
      id: "concurrent-winner",
      name: "Concurrent Co",
      website: "https://concurrent.in",
      description: null,
      industry: null,
      location: "Bengaluru",
      funding_stage: null,
      source_status: "discovered",
      created_at: "2026-12-05T00:00:00.000Z",
      updated_at: "2026-12-05T00:00:00.000Z",
    };

    const state: MockDbState = {
      startups: [],
      dataSources: [],
      simulateUniqueViolationOnInsert: concurrentWinner,
    };
    const client = createMockClient(state);

    const record = normalizeStartupRecord({
      name: "Concurrent Co",
      website: "https://www.concurrent.in/home",
      industry: "ClimateTech",
      source_name: "Feed A",
      source_url: "https://feed-a.example.org/concurrent",
    });

    const result = await upsertStartupWithClient(client, record);
    assert.equal(result.action, "updated");
    assert.equal(result.startupId, "concurrent-winner");
    assert.deepEqual(result.updatedFields, ["industry"]);
    assert.equal(result.provenanceAdded, true);
  });

  it("recovers from 23505 on concurrent website-less startup insert without overwriting existing fields", async () => {
    const concurrentWinner: StartupRow = {
      id: "concurrent-no-web",
      name: "Gamma   Systems",
      website: null,
      description: "Existing solid description",
      industry: null,
      location: "Bengaluru",
      funding_stage: null,
      source_status: "discovered",
      created_at: "2026-12-05T00:00:00.000Z",
      updated_at: "2026-12-05T00:00:00.000Z",
    };

    const state: MockDbState = {
      startups: [],
      dataSources: [],
      simulateUniqueViolationOnInsert: concurrentWinner,
    };
    const client = createMockClient(state);

    const record = normalizeStartupRecord({
      name: "gamma systems",
      location: "Bengaluru",
      description: "Should not overwrite",
      industry: "DeepTech",
      source_name: "CSV import",
      source_url: "https://gamma.example.org/listing",
    });

    const result = await upsertStartupWithClient(client, record);
    assert.equal(result.action, "updated");
    assert.equal(result.startupId, "concurrent-no-web");
    assert.deepEqual(result.updatedFields, ["industry"]);
    assert.equal(
      state.startups[0].description,
      "Existing solid description"
    );
    assert.equal(result.provenanceAdded, true);
  });

  it("handles 23505 unique violation on duplicate data_sources provenance insert safely", async () => {
    const state: MockDbState = {
      startups: [],
      dataSources: [],
      simulateProvenanceUniqueViolation: true,
    };
    const client = createMockClient(state);

    const res = await recordProvenanceWithClient(client, {
      entityType: "startup",
      entityId: "startup-1",
      sourceName: "CSV import",
      sourceUrl: "https://example.in/about",
    });

    assert.equal(res.added, false);
    assert.equal(res.sourceName, "CSV import");
  });
});
