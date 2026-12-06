import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Database } from "@/types/database.types";
import type { DiscoveryJobClient } from "./csv-importer-core";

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
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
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
const {
  CsvFormatError,
  importStartupsFromCsvWithClient,
  parseCsvMatrix,
  runCsvDiscoveryImportJobWithClient,
} = require("./csv-importer-core.ts") as typeof import("./csv-importer-core");

type StartupRow = Database["public"]["Tables"]["startups"]["Row"];
type DataSourceRow = Database["public"]["Tables"]["data_sources"]["Row"];
type DiscoveryJobRow = Database["public"]["Tables"]["discovery_jobs"]["Row"];

interface MockState {
  startups: StartupRow[];
  dataSources: DataSourceRow[];
  jobs: DiscoveryJobRow[];
}

function createMockDb(state: MockState): DiscoveryJobClient {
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
                job_type: payload.job_type ?? "csv_import",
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

  return { from } as unknown as DiscoveryJobClient;
}

describe("parseCsvMatrix", () => {
  it("strips UTF-8 BOM and parses quoted commas and escaped quotes", () => {
    const csv =
      '\uFEFFname,website,description,location\r\n"Sample, ""AI"" Labs",https://sample-ai.in,"Builds ""fast"", reliable tools","Bengaluru, India"\r\n';
    const matrix = parseCsvMatrix(csv);

    assert.equal(matrix.length, 2);
    assert.deepEqual(matrix[0], ["name", "website", "description", "location"]);
    assert.deepEqual(matrix[1], [
      'Sample, "AI" Labs',
      "https://sample-ai.in",
      'Builds "fast", reliable tools',
      "Bengaluru, India",
    ]);
  });

  it("throws CsvFormatError on unterminated quotes", () => {
    assert.throws(
      () => parseCsvMatrix('name,website\n"Unclosed,https://example.in'),
      CsvFormatError
    );
  });
});

describe("importStartupsFromCsvWithClient", () => {
  it("continues processing valid rows when invalid rows exist and reports accurate summary", async () => {
    const state: MockState = {
      startups: [
        {
          id: "existing-1",
          name: "Existing Co",
          website: "https://existing-co.in",
          description: null,
          industry: "FinTech",
          location: "Mumbai",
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

    const csv = [
      "\uFEFFname,website,description,industry,location,funding_stage,source_name,source_url",
      '"New Startup, Inc.",https://new-startup.in,"AI platform, B2B",AI,"Bengaluru, India",Seed,,https://new-startup.in/about',
      "Existing Co,https://www.existing-co.in/home,Enriched description,FinTech,Mumbai,Series A,Official Website,https://existing-co.in",
      ",https://missing-name.in,Missing name should fail,SaaS,Pune,Seed,Dir,https://dir.example.org",
      "Bad Url Co,not a valid url,Should fail,SaaS,Delhi,Seed,Dir,https://dir.example.org",
      "Missing Source Co,https://missing-source.in,Missing source_url should fail,SaaS,Delhi,Seed,Dir,",
      "Existing Co,https://existing-co.in,Enriched description,FinTech,Mumbai,Series A,Official Website,https://existing-co.in",
    ].join("\n");

    const summary = await importStartupsFromCsvWithClient(db, csv, {
      collectedAt: "2026-12-05T12:00:00.000Z",
    });

    assert.equal(summary.total_rows, 6);
    assert.equal(summary.processed, 3);
    assert.equal(summary.inserted, 1);
    assert.equal(summary.updated, 1);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.failed, 3);
    assert.equal(summary.errors.length, 3);
    assert.equal(summary.errors[0].row, 4);
    assert.equal(summary.errors[1].row, 5);
    assert.equal(summary.errors[2].row, 6);
    assert.equal(summary.errors[2].errors[0]?.field, "source_url");
    assert.equal(state.startups.length, 2);
    assert.equal(state.dataSources.length, 2);
    assert.equal(state.dataSources[0].source_name, "CSV import");
  });
});

describe("runCsvDiscoveryImportJobWithClient", () => {
  it("tracks job lifecycle to completed with records_found", async () => {
    const state: MockState = { startups: [], dataSources: [], jobs: [] };
    const db = createMockDb(state);

    const result = await runCsvDiscoveryImportJobWithClient(db, {
      userId: "user-123",
      fileName: "startups.csv",
      fileSizeBytes: 120,
      csvText:
        "name,website,source_url\nSample Co,https://sample.in,https://sample.in/about\n",
    });

    assert.equal(result.status, "completed");
    assert.equal(result.summary?.inserted, 1);
    assert.equal(state.jobs.length, 1);
    assert.equal(state.jobs[0].status, "completed");
    assert.equal(state.jobs[0].records_found, 1);
    assert.ok(state.jobs[0].completed_at);
  });

  it("marks job failed when CSV format is invalid or all rows fail", async () => {
    const state: MockState = { startups: [], dataSources: [], jobs: [] };
    const db = createMockDb(state);

    const badFormat = await runCsvDiscoveryImportJobWithClient(db, {
      userId: "user-123",
      fileName: "bad.csv",
      fileSizeBytes: 30,
      csvText: "website,industry\nhttps://example.in,SaaS\n",
    });

    assert.equal(badFormat.status, "failed");
    assert.equal(badFormat.summary, null);
    assert.equal(state.jobs[0].status, "failed");
    assert.ok(state.jobs[0].error_message);

    const allRowsFail = await runCsvDiscoveryImportJobWithClient(db, {
      userId: "user-123",
      fileName: "all-bad.csv",
      fileSizeBytes: 50,
      csvText: "name,website\n,https://no-name.in\n",
    });

    assert.equal(allRowsFail.status, "failed");
    assert.equal(allRowsFail.summary?.failed, 1);
    assert.equal(state.jobs[1].status, "failed");
    assert.equal(state.jobs[1].records_found, 0);
  });
});
