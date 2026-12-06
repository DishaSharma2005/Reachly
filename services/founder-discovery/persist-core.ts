import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { normalizeWhitespace } from "@/services/company-extraction/normalize";
import { recordProvenanceWithClient } from "@/services/company-extraction/provenance";
import {
  normalizeLinkedInUrl,
  type ValidatedFounderCandidate,
} from "./schema";

type FounderRow = Database["public"]["Tables"]["founders"]["Row"];
type FounderUpdate = Database["public"]["Tables"]["founders"]["Update"];

export type FounderPersistenceClient = Pick<SupabaseClient<Database>, "from">;

export type UpsertFounderAction = "inserted" | "updated" | "skipped";

export interface UpsertFounderResult {
  action: UpsertFounderAction;
  founder: FounderRow;
  provenanceAdded: boolean;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

async function findExistingFounder(
  client: FounderPersistenceClient,
  startupId: string,
  candidate: ValidatedFounderCandidate
): Promise<FounderRow | null> {
  const { data, error } = await client
    .from("founders")
    .select("*")
    .eq("startup_id", startupId);

  if (error) {
    throw new Error(`Failed to query existing founders: ${error.message}`);
  }

  const rows = (data ?? []) as FounderRow[];
  const targetName = candidate.full_name.toLowerCase();
  const targetLinkedIn = candidate.linkedin_url?.toLowerCase() ?? null;

  return (
    rows.find((row) => {
      const rowName = normalizeWhitespace(row.full_name)?.toLowerCase() ?? "";
      if (rowName === targetName) return true;

      if (targetLinkedIn) {
        const rowLinkedIn = normalizeLinkedInUrl(row.linkedin_url)?.toLowerCase();
        if (rowLinkedIn && rowLinkedIn === targetLinkedIn) return true;
      }

      return false;
    }) ?? null
  );
}

function buildFounderUpdates(
  existing: FounderRow,
  incoming: ValidatedFounderCandidate
): FounderUpdate {
  const updates: FounderUpdate = {};

  if (!normalizeWhitespace(existing.designation) && incoming.designation) {
    updates.designation = incoming.designation;
  }
  if (!normalizeLinkedInUrl(existing.linkedin_url) && incoming.linkedin_url) {
    updates.linkedin_url = incoming.linkedin_url;
  }
  if (
    incoming.source_confidence !== null &&
    (existing.source_confidence === null ||
      incoming.source_confidence > existing.source_confidence)
  ) {
    updates.source_confidence = incoming.source_confidence;
  }

  return updates;
}

/**
 * Deduplicates, inserts or selectively enriches a founder record, and logs
 * provenance in `data_sources` with `entity_type = 'founder'`.
 */
export async function upsertFounderWithClient(
  client: FounderPersistenceClient,
  startupId: string,
  candidate: ValidatedFounderCandidate,
  options: { collectedAt?: string } = {}
): Promise<UpsertFounderResult> {
  const collectedAt = options.collectedAt ?? new Date().toISOString();

  let existing = await findExistingFounder(client, startupId, candidate);

  if (!existing) {
    const { data: inserted, error: insertError } = await client
      .from("founders")
      .insert({
        startup_id: startupId,
        full_name: candidate.full_name,
        designation: candidate.designation,
        linkedin_url: candidate.linkedin_url,
        source_confidence: candidate.source_confidence,
      })
      .select("*")
      .single();

    if (!insertError && inserted) {
      const founder = inserted as FounderRow;
      const prov = await recordProvenanceWithClient(client, {
        entityType: "founder",
        entityId: founder.id,
        sourceName: candidate.source_name ?? "Company Website",
        sourceUrl: candidate.source_url,
        collectedAt,
      });

      return {
        action: "inserted",
        founder,
        provenanceAdded: prov.added,
      };
    }

    if (!isUniqueViolation(insertError)) {
      throw new Error(
        `Failed to insert founder: ${insertError?.message ?? "Unknown error"}`
      );
    }

    existing = await findExistingFounder(client, startupId, candidate);
    if (!existing) {
      throw new Error(
        "Founder unique constraint conflict (23505) occurred, but existing record could not be reloaded."
      );
    }
  }

  const updates = buildFounderUpdates(existing, candidate);
  let updatedFounder = existing;

  if (Object.keys(updates).length > 0) {
    const { data: updated, error: updateError } = await client
      .from("founders")
      .update(updates)
      .eq("id", existing.id)
      .select("*")
      .single();

    if (updateError) {
      throw new Error(`Failed to enrich founder: ${updateError.message}`);
    }
    if (updated) {
      updatedFounder = updated as FounderRow;
    }
  }

  const prov = await recordProvenanceWithClient(client, {
    entityType: "founder",
    entityId: updatedFounder.id,
    sourceName: candidate.source_name ?? "Company Website",
    sourceUrl: candidate.source_url,
    collectedAt,
  });

  return {
    action: Object.keys(updates).length > 0 ? "updated" : "skipped",
    founder: updatedFounder,
    provenanceAdded: prov.added,
  };
}
