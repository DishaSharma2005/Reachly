import type { Database } from "@/types/database.types";
import {
  extractFoundersFromWebsite,
  extractFoundersFromWebSearch,
  type ExtractFoundersOptions,
} from "./extract";
import {
  upsertFounderWithClient,
  type FounderPersistenceClient,
} from "./persist-core";

type StartupRow = Pick<
  Database["public"]["Tables"]["startups"]["Row"],
  "id" | "name" | "website"
>;
type FounderRow = Database["public"]["Tables"]["founders"]["Row"];

export class FounderDiscoveryError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "FounderDiscoveryError";
    this.statusCode = statusCode;
  }
}

export interface DiscoverFoundersResult {
  status: "found" | "not_found";
  startupId: string;
  startupName: string;
  inserted: number;
  updated: number;
  skipped: number;
  founders: FounderRow[];
  pagesChecked: string[];
  blockedByRobots: boolean;
}

/**
 * Discovers, deduplicates, and persists founders for an existing startup
 * using its official public website and subpages.
 */
export async function discoverFoundersForStartupWithClient(
  client: FounderPersistenceClient,
  startupId: string,
  options: ExtractFoundersOptions & { collectedAt?: string } = {}
): Promise<DiscoverFoundersResult> {
  const { data: startupData, error: startupErr } = await client
    .from("startups")
    .select("id, name, website")
    .eq("id", startupId)
    .maybeSingle();

  if (startupErr) {
    throw new Error(`Failed to load startup: ${startupErr.message}`);
  }

  const startup = startupData as StartupRow | null;
  if (!startup) {
    throw new FounderDiscoveryError("Startup not found.", 404);
  }

  if (!startup.website || !startup.website.trim()) {
    throw new FounderDiscoveryError(
      "Startup does not have a website URL to inspect for founders.",
      422
    );
  }

  let extraction = await extractFoundersFromWebsite(startup.website, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });

  if (extraction.candidates.length === 0) {
    const webFallback = await extractFoundersFromWebSearch(startup.name, {
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
    });
    if (webFallback.candidates.length > 0) {
      extraction = {
        candidates: webFallback.candidates,
        pagesChecked: [
          ...extraction.pagesChecked,
          ...webFallback.pagesChecked,
        ],
        blockedByRobots: extraction.blockedByRobots,
      };
    }
  }

  if (extraction.candidates.length === 0) {
    return {
      status: "not_found",
      startupId: startup.id,
      startupName: startup.name,
      inserted: 0,
      updated: 0,
      skipped: 0,
      founders: [],
      pagesChecked: extraction.pagesChecked,
      blockedByRobots: extraction.blockedByRobots,
    };
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const founders: FounderRow[] = [];

  for (const candidate of extraction.candidates) {
    const res = await upsertFounderWithClient(client, startup.id, candidate, {
      collectedAt: options.collectedAt,
    });
    founders.push(res.founder);
    if (res.action === "inserted") inserted++;
    else if (res.action === "updated") updated++;
    else skipped++;
  }

  return {
    status: "found",
    startupId: startup.id,
    startupName: startup.name,
    inserted,
    updated,
    skipped,
    founders,
    pagesChecked: extraction.pagesChecked,
    blockedByRobots: extraction.blockedByRobots,
  };
}
