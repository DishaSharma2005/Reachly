import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { normalizeDomain, normalizeWhitespace, type NormalizedStartupRecord } from "./normalize";
import { recordProvenanceWithClient } from "./provenance";

type StartupRow = Database["public"]["Tables"]["startups"]["Row"];
type StartupUpdate = Database["public"]["Tables"]["startups"]["Update"];

export type UpsertStartupAction = "inserted" | "updated" | "skipped";

export interface UpsertStartupOptions {
  collectedAt?: string;
}

export interface UpsertStartupResult {
  action: UpsertStartupAction;
  startupId: string;
  updatedFields: Array<keyof StartupUpdate>;
  provenanceAdded: boolean;
}

/**
 * Minimal Supabase client contract required for startup persistence.
 * Allows unit testing with lightweight in-memory mocks while accepting
 * SupabaseClient<Database> in production.
 */
export type StartupPersistenceClient = Pick<SupabaseClient<Database>, "from">;

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

async function findStartupByNormalizedDomain(
  client: StartupPersistenceClient,
  normalizedDomain: string
): Promise<StartupRow | null> {
  const escapedDomain = escapeIlikePattern(normalizedDomain);
  const { data, error } = await client
    .from("startups")
    .select("*")
    .not("website", "is", null)
    .ilike("website", `%${escapedDomain}%`);

  if (error) {
    throw new Error(`Failed to query startups by domain: ${error.message}`);
  }

  const rows = (data ?? []) as StartupRow[];
  return (
    rows.find((row) => normalizeDomain(row.website) === normalizedDomain) ?? null
  );
}

async function findStartupByNameAndLocation(
  client: StartupPersistenceClient,
  normalizedName: string,
  normalizedLocation: string | null
): Promise<StartupRow | null> {
  const namePattern = escapeIlikePattern(normalizedName).replace(/\s+/g, "%");
  const { data, error } = await client
    .from("startups")
    .select("*")
    .ilike("name", namePattern);

  if (error) {
    throw new Error(
      `Failed to query startups by name and location: ${error.message}`
    );
  }

  const targetName = normalizedName.toLowerCase();
  const targetLocation = normalizedLocation?.toLowerCase() ?? null;

  const rows = (data ?? []) as StartupRow[];
  return (
    rows.find((row) => {
      const rowName = normalizeWhitespace(row.name)?.toLowerCase() ?? null;
      if (rowName !== targetName) {
        return false;
      }
      const rowLocation =
        normalizeWhitespace(row.location)?.toLowerCase() ?? null;
      return rowLocation === targetLocation;
    }) ?? null
  );
}

async function findExistingStartup(
  client: StartupPersistenceClient,
  record: NormalizedStartupRecord
): Promise<StartupRow | null> {
  if (record.normalized_domain) {
    return findStartupByNormalizedDomain(client, record.normalized_domain);
  }
  return findStartupByNameAndLocation(client, record.name, record.location);
}

function buildEnrichmentUpdates(
  existing: StartupRow,
  incoming: NormalizedStartupRecord
): StartupUpdate {
  const updates: StartupUpdate = {};

  if (!normalizeDomain(existing.website) && incoming.website) {
    updates.website = incoming.website;
  }
  if (!normalizeWhitespace(existing.description) && incoming.description) {
    updates.description = incoming.description;
  }
  if (!normalizeWhitespace(existing.industry) && incoming.industry) {
    updates.industry = incoming.industry;
  }
  if (!normalizeWhitespace(existing.location) && incoming.location) {
    updates.location = incoming.location;
  }
  if (!normalizeWhitespace(existing.funding_stage) && incoming.funding_stage) {
    updates.funding_stage = incoming.funding_stage;
  }

  return updates;
}

async function persistStartupProvenance(
  client: StartupPersistenceClient,
  startupId: string,
  record: NormalizedStartupRecord,
  collectedAt: string
): Promise<boolean> {
  const result = await recordProvenanceWithClient(client, {
    entityType: "startup",
    entityId: startupId,
    sourceName: record.source_name,
    sourceUrl: record.source_url,
    collectedAt,
  });
  return result.added;
}

/**
 * Deduplicates, inserts or selectively enriches a startup record, and logs
 * non-duplicate provenance in `data_sources`.
 */
export async function upsertStartupWithClient(
  client: StartupPersistenceClient,
  record: NormalizedStartupRecord,
  options: UpsertStartupOptions = {}
): Promise<UpsertStartupResult> {
  const collectedAt = options.collectedAt ?? new Date().toISOString();

  let existing = await findExistingStartup(client, record);

  if (!existing) {
    const { data: inserted, error: insertError } = await client
      .from("startups")
      .insert({
        name: record.name,
        website: record.website,
        description: record.description,
        industry: record.industry,
        location: record.location,
        funding_stage: record.funding_stage,
        source_status: "discovered",
      })
      .select("*")
      .single();

    if (!insertError && inserted) {
      const startup = inserted as StartupRow;
      const provenanceAdded = await persistStartupProvenance(
        client,
        startup.id,
        record,
        collectedAt
      );
      return {
        action: "inserted",
        startupId: startup.id,
        updatedFields: [],
        provenanceAdded,
      };
    }

    if (!isUniqueViolation(insertError)) {
      throw new Error(
        `Failed to insert startup: ${insertError?.message ?? "Unknown error"}`
      );
    }

    // Handle concurrent insert hitting startups_normalized_domain_uidx (23505)
    existing = await findExistingStartup(client, record);
    if (!existing) {
      throw new Error(
        "Startup unique constraint conflict (23505) occurred, but existing record could not be reloaded."
      );
    }
  }

  const updates = buildEnrichmentUpdates(existing, record);
  const updatedFields = Object.keys(updates) as Array<keyof StartupUpdate>;

  if (updatedFields.length > 0) {
    const { error: updateError } = await client
      .from("startups")
      .update(updates)
      .eq("id", existing.id);

    if (updateError) {
      throw new Error(`Failed to enrich startup: ${updateError.message}`);
    }
  }

  const provenanceAdded = await persistStartupProvenance(
    client,
    existing.id,
    record,
    collectedAt
  );

  return {
    action: updatedFields.length > 0 ? "updated" : "skipped",
    startupId: existing.id,
    updatedFields,
    provenanceAdded,
  };
}
