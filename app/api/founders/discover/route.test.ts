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
const { handleDiscoverFoundersRequest } =
  require("./handler.ts") as typeof import("./handler");
const { FounderDiscoveryError } =
  require("../../../../services/founder-discovery/discover-core.ts") as typeof import("@/services/founder-discovery/discover-core");

function jsonReq(body: unknown): Request {
  return new Request("http://localhost:3000/api/founders/discover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("handleDiscoverFoundersRequest", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const res = await handleDiscoverFoundersRequest(
      jsonReq({ startupId: "11111111-1111-4111-8111-111111111111" }),
      {
        authenticate: async () => ({ userId: null }),
        discoverForStartup: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(res.status, 401);
  });

  it("rejects invalid UUID and unexpected fields with 400", async () => {
    const badUuid = await handleDiscoverFoundersRequest(
      jsonReq({ startupId: "not-a-uuid" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        discoverForStartup: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(badUuid.status, 400);

    const extraUrl = await handleDiscoverFoundersRequest(
      jsonReq({
        startupId: "11111111-1111-4111-8111-111111111111",
        url: "https://evil.example",
      }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        discoverForStartup: async () => {
          throw new Error("Should not run");
        },
      }
    );
    assert.equal(extraUrl.status, 400);
  });

  it("returns 200 on success and maps 404/422 FounderDiscoveryError", async () => {
    const okRes = await handleDiscoverFoundersRequest(
      jsonReq({ startupId: "11111111-1111-4111-8111-111111111111" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        discoverForStartup: async () => ({
          status: "found",
          startupId: "11111111-1111-4111-8111-111111111111",
          startupName: "Sample Co",
          inserted: 2,
          updated: 0,
          skipped: 0,
          founders: [],
          pagesChecked: ["https://sample.in/about"],
          blockedByRobots: false,
        }),
      }
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.inserted, 2);

    const notFoundRes = await handleDiscoverFoundersRequest(
      jsonReq({ startupId: "11111111-1111-4111-8111-111111111111" }),
      {
        authenticate: async () => ({ userId: "user-1" }),
        discoverForStartup: async () => {
          throw new FounderDiscoveryError("Startup not found.", 404);
        },
      }
    );
    assert.equal(notFoundRes.status, 404);
  });
});
