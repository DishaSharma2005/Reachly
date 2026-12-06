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
const { handleImportCsvRequest } = require("./handler.ts") as typeof import("./handler");

function createCsvRequest(file: File | null): Request {
  const formData = new FormData();
  if (file) {
    formData.set("file", file);
  }
  return new Request("http://localhost:3000/api/discovery/import-csv", {
    method: "POST",
    body: formData,
  });
}

describe("handleImportCsvRequest", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const req = createCsvRequest(
      new File(["name\nSample Co\n"], "startups.csv", { type: "text/csv" })
    );

    const res = await handleImportCsvRequest(req, {
      authenticate: async () => ({ userId: null }),
      runImportJob: async () => {
        throw new Error("Should not run when unauthenticated");
      },
    });

    assert.equal(res.status, 401);
    assert.equal(res.body.error, "Authentication required.");
  });

  it("rejects missing file with 400 and non-csv file with 415", async () => {
    const missingRes = await handleImportCsvRequest(createCsvRequest(null), {
      authenticate: async () => ({ userId: "user-1" }),
      runImportJob: async () => {
        throw new Error("Should not run");
      },
    });
    assert.equal(missingRes.status, 400);

    const badTypeReq = createCsvRequest(
      new File(['{"hello":"world"}'], "data.json", {
        type: "application/json",
      })
    );
    const badTypeRes = await handleImportCsvRequest(badTypeReq, {
      authenticate: async () => ({ userId: "user-1" }),
      runImportJob: async () => {
        throw new Error("Should not run");
      },
    });
    assert.equal(badTypeRes.status, 415);
  });

  it("rejects empty CSV files with 400", async () => {
    const req = createCsvRequest(
      new File([""], "empty.csv", { type: "text/csv" })
    );

    const res = await handleImportCsvRequest(req, {
      authenticate: async () => ({ userId: "user-1" }),
      runImportJob: async () => {
        throw new Error("Should not run");
      },
    });
    assert.equal(res.status, 400);
  });

  it("returns 200 with jobId and summary for valid authenticated CSV upload", async () => {
    const req = createCsvRequest(
      new File(["name,website\nSample Co,https://sample.in\n"], "startups.csv", {
        type: "text/csv",
      })
    );

    const res = await handleImportCsvRequest(req, {
      authenticate: async () => ({ userId: "user-1" }),
      runImportJob: async (input) => {
        assert.equal(input.userId, "user-1");
        assert.equal(input.fileName, "startups.csv");
        return {
          jobId: "job-1",
          status: "completed",
          errorMessage: null,
          summary: {
            total_rows: 1,
            processed: 1,
            inserted: 1,
            updated: 0,
            skipped: 0,
            failed: 0,
            errors: [],
          },
        };
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.jobId, "job-1");
    assert.equal(res.body.status, "completed");
  });

  it("returns 422 when CSV format validation fails", async () => {
    const req = createCsvRequest(
      new File(["website\nhttps://sample.in\n"], "bad.csv", {
        type: "text/csv",
      })
    );

    const res = await handleImportCsvRequest(req, {
      authenticate: async () => ({ userId: "user-1" }),
      runImportJob: async () => ({
        jobId: "job-2",
        status: "failed",
        errorMessage: 'CSV header must include a required "name" column.',
        summary: null,
      }),
    });

    assert.equal(res.status, 422);
    assert.equal(res.body.status, "failed");
  });
});
