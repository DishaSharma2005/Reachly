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
const { generatePersonalizedColdEmail } =
  require("./generate.ts") as typeof import("./generate");

describe("generatePersonalizedColdEmail", () => {
  it("generates a truthful cold email grounded in profile and startup overlap", () => {
    const email = generatePersonalizedColdEmail({
      profile: {
        full_name: "Disha Sharma",
        education: [
          {
            institution: "Dronacharya College of Engineering",
            degree: "B.Tech",
            field: null,
            period: "2024 - 2028",
          },
        ],
        experience: [
          {
            kind: "experience",
            title: "Software Developer Intern",
            organization: "CareEase",
            period: "04/2026 - 07/2026",
            description: "Built Python and PostgreSQL APIs.",
          },
        ],
        skills: ["TypeScript", "PostgreSQL", "Python"],
        interests: ["FinTech"],
      },
      startup: {
        id: "s-1",
        name: "PayFlow",
        website: "https://payflow.in",
        description: "Payment APIs built on PostgreSQL.",
        industry: "FinTech",
        location: "Bengaluru",
        funding_stage: "Seed",
      },
      founder: {
        id: "f-1",
        full_name: "Rohan Verma",
        designation: "Co-Founder & CEO",
      },
    });

    assert.match(email.subject, /Disha Sharma/);
    assert.match(email.subject, /PayFlow/);
    assert.match(email.body, /^Hi Rohan,/);
    assert.match(email.body, /PostgreSQL/);
    assert.match(email.body, /CareEase/);
    assert.match(email.body, /Dronacharya College of Engineering/);
  });
});
