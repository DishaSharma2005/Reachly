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
        ? new URL(`../../../../${specifier.slice(2)}.ts`, context.parentURL)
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
const { handleRunDiscoveryRequest } =
  require("./handler.ts") as typeof import("./handler");
const { ConnectorError } =
  require("../../../../services/connectors/types.ts") as typeof import("@/services/connectors/types");

function jsonReq(body: unknown): Request {
  return new Request("http://localhost:3000/api/discovery/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("handleRunDiscoveryRequest", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const res = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "wikidata" }),
      {
        authenticate: async () => ({ userId: null }),
        runConnectorJob: async () => {
          throw new Error("Should not run");
        },
      }
    );

    assert.equal(res.status, 401);
  });

  it("rejects unsupported connectorId, arbitrary url fields, and invalid limits with 400", async () => {
    const unsupported = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "arbitrary_scraper" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(unsupported.status, 400);

    const arbitraryUrl = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "wikidata", url: "https://evil.example/ssrf" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(arbitraryUrl.status, 400);

    const badLimit = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "yc_oss", limit: 500 }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(badLimit.status, 400);
  });

  it("returns 200 with structured discovery summary on valid request", async () => {
    const res = await handleRunDiscoveryRequest(
      jsonReq({
        connectorId: "yc_oss",
        industry: "FinTech",
        limit: 10,
        page: 1,
      }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async (input) => {
          assert.equal(input.userId, "user-1");
          assert.equal(input.connectorId, "yc_oss");
          return {
            status: "completed",
            connectorId: "yc_oss",
            sourceName: "YC Open Source Directory",
            totalFetched: 5,
            validRecords: 4,
            inserted: 3,
            updated: 1,
            skipped: 0,
            failed: 1,
            errors: [
              {
                index: 4,
                name: "Bad Row",
                errors: [{ field: "source_url", message: "Invalid URL" }],
              },
            ],
            discoveryJobId: "job-123",
            hasMore: true,
            nextPage: 2,
            errorMessage: null,
          };
        },
      }
    );

    assert.equal(res.status, 200);
    assert.equal(res.body.discoveryJobId, "job-123");
    assert.equal(res.body.inserted, 3);
    assert.equal(res.body.failed, 1);
  });

  it("maps ConnectorError RATE_LIMITED, TIMEOUT, and NETWORK_ERROR to 429, 504, and 502", async () => {
    const rateLimited = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "github" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new ConnectorError({
            message: "Rate limit",
            code: "RATE_LIMITED",
            connectorId: "github",
            statusCode: 429,
            retryAfterSeconds: 60,
          });
        },
      }
    );
    assert.equal(rateLimited.status, 429);
    assert.equal(rateLimited.headers?.["Retry-After"], "60");

    const timedOut = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "wikidata" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new ConnectorError({
            message: "Timed out",
            code: "TIMEOUT",
            connectorId: "wikidata",
          });
        },
      }
    );
    assert.equal(timedOut.status, 504);

    const networkErr = await handleRunDiscoveryRequest(
      jsonReq({ connectorId: "yc_oss" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        runConnectorJob: async () => {
          throw new ConnectorError({
            message: "Network failure",
            code: "NETWORK_ERROR",
            connectorId: "yc_oss",
          });
        },
      }
    );
    assert.equal(networkErr.status, 502);
  });
});
