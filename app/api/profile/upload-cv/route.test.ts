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
const { handleUploadCvRequest } =
  require("./handler.ts") as typeof import("./handler");

function pdfRequest(bytes: Uint8Array, name = "resume.pdf", type = "application/pdf") {
  const formData = new FormData();
  formData.set(
    "file",
    new File([Buffer.from(bytes)], name, { type })
  );
  return new Request("http://localhost:3000/api/profile/upload-cv", {
    method: "POST",
    body: formData,
  });
}

describe("handleUploadCvRequest", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const res = await handleUploadCvRequest(
      pdfRequest(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])),
      {
        authenticate: async () => ({ userId: null }),
        uploadResumeToStorage: async () => {
          throw new Error("Should not upload");
        },
        extractText: async () => "",
        extractProfile: () => ({
          full_name: null,
          education: [],
          experience: [],
          skills: [],
          interests: [],
        }),
        saveProfile: async () => {},
      }
    );
    assert.equal(res.status, 401);
  });

  it("rejects invalid non-PDF payloads with 400", async () => {
    const res = await handleUploadCvRequest(
      pdfRequest(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]), "bad.pdf"),
      {
        authenticate: async () => ({ userId: "user-abc" }),
        uploadResumeToStorage: async () => {
          throw new Error("Should not upload");
        },
        extractText: async () => "",
        extractProfile: () => ({
          full_name: null,
          education: [],
          experience: [],
          skills: [],
          interests: [],
        }),
        saveProfile: async () => {},
      }
    );
    assert.equal(res.status, 400);
  });

  it("isolates storage path by authenticated userId and saves extracted profile", async () => {
    let savedPath = "";
    let savedUserId = "";

    const res = await handleUploadCvRequest(
      pdfRequest(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])),
      {
        authenticate: async () => ({ userId: "user-isolated-123" }),
        uploadResumeToStorage: async ({ userId, path }) => {
          assert.equal(userId, "user-isolated-123");
          assert.ok(path.startsWith("user-isolated-123/resume-"));
          savedPath = path;
        },
        extractText: async () => "Vikram Rao\nSkills\nTypeScript, SQL",
        extractProfile: () => ({
          full_name: "Vikram Rao",
          education: [],
          experience: [],
          skills: ["TypeScript", "SQL"],
          interests: [],
        }),
        saveProfile: async ({ userId, resumePath }) => {
          savedUserId = userId;
          assert.equal(resumePath, savedPath);
        },
      }
    );

    assert.equal(res.status, 200);
    assert.equal(savedUserId, "user-isolated-123");
    assert.ok(savedPath.startsWith("user-isolated-123/"));
  });

  it("returns 422 with resumePath preserved when PDF text parsing fails", async () => {
    const res = await handleUploadCvRequest(
      pdfRequest(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])),
      {
        authenticate: async () => ({ userId: "user-123" }),
        uploadResumeToStorage: async () => {},
        extractText: async () => {
          throw new Error("Simulated pdfjs worker failure");
        },
        extractProfile: () => ({
          full_name: null,
          education: [],
          experience: [],
          skills: [],
          interests: [],
        }),
        saveProfile: async () => {
          throw new Error("Should not save profile on parse failure");
        },
      }
    );

    assert.equal(res.status, 422);
    assert.ok(
      typeof res.body.resumePath === "string" &&
        res.body.resumePath.startsWith("user-123/")
    );
  });
});
