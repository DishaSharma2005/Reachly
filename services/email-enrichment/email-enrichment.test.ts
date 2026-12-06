import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { EmailEnrichmentClient } from "./persist-core";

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
        ? new URL(`./${specifier.slice(2)}.ts`, pathToFileURL(process.cwd() + "/"))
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
const { generateFounderEmailCandidates } =
  require("./generate.ts") as typeof import("./generate");
const { enrichFounderEmailsWithClient } =
  require("./persist-core.ts") as typeof import("./persist-core");

describe("generateFounderEmailCandidates", () => {
  it("generates normalized corporate email patterns from founder name and domain", () => {
    const patterns = generateFounderEmailCandidates(
      "  Priya   Nair ",
      "https://www.Sample-Co.in/about"
    );

    assert.deepEqual(
      patterns.map((p) => p.email),
      [
        "priya@sample-co.in",
        "priya.nair@sample-co.in",
        "pnair@sample-co.in",
        "priyanair@sample-co.in",
      ]
    );
  });

  it("returns empty array when domain is missing", () => {
    assert.deepEqual(generateFounderEmailCandidates("Priya Nair", null), []);
  });
});

describe("enrichFounderEmailsWithClient", () => {
  it("verifies MX records and persists mx_valid / mx_missing statuses", async () => {
    const upserted: Record<string, unknown>[] = [];
    const client = {
      from: (table: string) => {
        if (table === "founders") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "f-1",
                    full_name: "Priya Nair",
                    startup_id: "s-1",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "startups") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "s-1",
                    name: "Sample Co",
                    website: "https://sample.in",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "founder_emails") {
          return {
            upsert: (rows: Record<string, unknown>[]) => {
              upserted.push(...rows);
              return {
                select: async () => ({
                  data: rows.map((r, i) => ({ id: `fe-${i}`, ...r })),
                  error: null,
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as EmailEnrichmentClient;

    const validRes = await enrichFounderEmailsWithClient(client, "f-1", {
      mxResolver: async () => [{ exchange: "aspmx.l.google.com", priority: 1 }],
    });

    assert.equal(validRes.hasMx, true);
    assert.equal(validRes.emails.length, 4);
    assert.equal(validRes.emails[0].verification_status, "mx_valid");

    const missingRes = await enrichFounderEmailsWithClient(client, "f-1", {
      mxResolver: async () => {
        throw new Error("ENOTFOUND");
      },
    });
    assert.equal(missingRes.hasMx, false);
    assert.equal(missingRes.emails[0].verification_status, "mx_missing");
  });
});
