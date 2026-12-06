import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ExtractedProfile } from "@/services/profile-extraction/schema";
import type {
  MatchingReadClient,
  MatchingWriteClient,
} from "./match-core";
import type { MatchableFounder, MatchableStartup } from "./score";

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
const { scoreStartupsForProfile } =
  require("./score.ts") as typeof import("./score");
const {
  computeMatchesForUserWithClient,
  recalculateAndPersistMatchesWithClient,
} = require("./match-core.ts") as typeof import("./match-core");

const sampleProfile: ExtractedProfile = {
  full_name: "Ananya Sharma",
  education: [
    {
      institution: "Sample Institute of Technology",
      degree: "B.Tech",
      field: "CS",
      period: "2022 - 2026",
    },
  ],
  experience: [
    {
      kind: "experience",
      title: "Backend Intern",
      organization: "PayStack Demo",
      period: "05/2025 - 08/2025",
      description:
        "Built PostgreSQL and FastAPI payment APIs with OAuth authentication.",
    },
    {
      kind: "project",
      title: "Trading Simulator",
      organization: null,
      period: null,
      description:
        "Stock trading transaction engine using React.js, PostgreSQL, and Stripe.",
    },
  ],
  skills: ["TypeScript", "PostgreSQL", "FastAPI", "React.js", "Stripe"],
  interests: ["FinTech", "SaaS"],
};

describe("scoreStartupsForProfile", () => {
  it("ranks relevant startups higher and produces 2-3 grounded reasons", () => {
    const startups: MatchableStartup[] = [
      {
        id: "s-climate",
        name: "Battery Grid Co",
        website: "https://battery.example.in",
        description: "Lithium battery recycling and electric cargo hardware.",
        industry: "ClimateTech",
        location: "Delhi",
        funding_stage: "Seed",
      },
      {
        id: "s-fintech",
        name: "PayFlow India",
        website: "https://payflow.example.in",
        description:
          "Payment APIs and PostgreSQL ledger infrastructure for FinTech merchants.",
        industry: "FinTech",
        location: "Bengaluru",
        funding_stage: "Series A",
      },
    ];

    const founders: MatchableFounder[] = [
      {
        id: "f-1",
        startup_id: "s-fintech",
        full_name: "Rohan Verma",
        designation: "Co-Founder & CEO",
        linkedin_url: "https://www.linkedin.com/in/rohan-verma",
      },
    ];

    const ranked = scoreStartupsForProfile(sampleProfile, startups, founders);

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].startup.id, "s-fintech");
    assert.ok(ranked[0].score > ranked[1].score);
    assert.ok(ranked[0].score >= 50 && ranked[0].score <= 100);
    assert.ok(ranked[0].reasons.length >= 2 && ranked[0].reasons.length <= 3);
    assert.ok(ranked[0].matchedSkills.includes("PostgreSQL"));
    assert.equal(ranked[0].founders.length, 1);
    assert.equal(ranked[1].founders.length, 0);
  });
});

describe("computeMatchesForUserWithClient & recalculateAndPersistMatchesWithClient", () => {
  function makeMockClients(options: {
    profileRow: Record<string, unknown> | null;
    startups: MatchableStartup[];
    founders: MatchableFounder[];
  }) {
    const upsertedMatches: unknown[] = [];

    const readClient = {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: options.profileRow,
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "startups") {
          return {
            select: () => ({
              order: () => ({
                limit: async () => ({ data: options.startups, error: null }),
              }),
            }),
          };
        }
        if (table === "founders") {
          return {
            select: () => ({
              limit: async () => ({ data: options.founders, error: null }),
            }),
          };
        }
        throw new Error(`Unexpected read table: ${table}`);
      },
    } as unknown as MatchingReadClient;

    const adminClient = {
      from: (table: string) => {
        if (table === "matches") {
          return {
            upsert: async (rows: unknown[]) => {
              upsertedMatches.push(...rows);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected write table: ${table}`);
      },
    } as unknown as MatchingWriteClient;

    return { readClient, adminClient, upsertedMatches };
  }

  it("handles missing profile and missing startups safely", async () => {
    const noProfile = makeMockClients({
      profileRow: null,
      startups: [],
      founders: [],
    });
    const res1 = await computeMatchesForUserWithClient(
      noProfile.readClient,
      "user-1"
    );
    assert.equal(res1.hasProfile, false);
    assert.deepEqual(res1.matches, []);

    const noStartups = makeMockClients({
      profileRow: {
        id: "user-1",
        full_name: "Ananya",
        skills: ["TypeScript"],
        interests: [],
        education: [],
        experience: [],
      },
      startups: [],
      founders: [],
    });
    const res2 = await computeMatchesForUserWithClient(
      noStartups.readClient,
      "user-1"
    );
    assert.equal(res2.hasProfile, true);
    assert.deepEqual(res2.matches, []);
  });

  it("persists founder matches to matches table via adminClient", async () => {
    const mock = makeMockClients({
      profileRow: {
        id: "user-1",
        full_name: "Ananya",
        skills: ["PostgreSQL", "FastAPI"],
        interests: ["FinTech"],
        education: [],
        experience: [],
      },
      startups: [
        {
          id: "s-1",
          name: "PayFlow",
          website: "https://payflow.in",
          description: "FinTech APIs on PostgreSQL",
          industry: "FinTech",
          location: "Bengaluru",
          funding_stage: "Seed",
        },
        {
          id: "s-no-founder",
          name: "Stealth Co",
          website: null,
          description: "SaaS",
          industry: "SaaS",
          location: "Mumbai",
          funding_stage: null,
        },
      ],
      founders: [
        {
          id: "f-1",
          startup_id: "s-1",
          full_name: "Rohan Verma",
          designation: "Founder",
          linkedin_url: null,
        },
      ],
    });

    const res = await recalculateAndPersistMatchesWithClient(
      mock.readClient,
      mock.adminClient,
      "user-1"
    );

    assert.equal(res.matches.length, 2);
    assert.equal(res.persistedFounderMatches, 1);
    assert.equal(mock.upsertedMatches.length, 1);
  });
});
