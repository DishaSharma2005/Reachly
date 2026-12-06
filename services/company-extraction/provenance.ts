import type { SupabaseClient } from "@supabase/supabase-js";
import type { DataSourceEntityType, Database } from "@/types/database.types";
import { normalizeDomain, normalizeWhitespace } from "./normalize";

export type ProvenancePersistenceClient = Pick<
  SupabaseClient<Database>,
  "from"
>;

export interface RecordProvenanceInput {
  entityType: DataSourceEntityType;
  entityId: string;
  sourceName: string | null | undefined;
  sourceUrl?: string | null | undefined;
  collectedAt?: string;
}

export interface RecordProvenanceResult {
  added: boolean;
  sourceName: string | null;
  sourceUrl: string | null;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

/**
 * Persists a provenance entry in `data_sources` while preventing duplicate
 * (entity_type, entity_id, source_name, source_url) records.
 * Preserves multiple distinct sources for the same entity and handles
 * concurrent 23505 unique violations safely.
 */
export async function recordProvenanceWithClient(
  client: ProvenancePersistenceClient,
  input: RecordProvenanceInput
): Promise<RecordProvenanceResult> {
  const normalizedUrl = normalizeWhitespace(input.sourceUrl);
  const normalizedName =
    normalizeWhitespace(input.sourceName) ??
    (normalizedUrl ? normalizeDomain(normalizedUrl) : null);

  if (!normalizedName) {
    return { added: false, sourceName: null, sourceUrl: normalizedUrl };
  }

  let existingQuery = client
    .from("data_sources")
    .select("id")
    .eq("entity_type", input.entityType)
    .eq("entity_id", input.entityId)
    .eq("source_name", normalizedName);

  existingQuery =
    normalizedUrl !== null
      ? existingQuery.eq("source_url", normalizedUrl)
      : existingQuery.is("source_url", null);

  const { data: existingRows, error: lookupError } =
    await existingQuery.limit(1);

  if (lookupError) {
    throw new Error(
      `Failed to check existing data_sources: ${lookupError.message}`
    );
  }

  if (existingRows && existingRows.length > 0) {
    return {
      added: false,
      sourceName: normalizedName,
      sourceUrl: normalizedUrl,
    };
  }

  const { error: insertError } = await client.from("data_sources").insert({
    entity_type: input.entityType,
    entity_id: input.entityId,
    source_name: normalizedName,
    source_url: normalizedUrl,
    collected_at: input.collectedAt ?? new Date().toISOString(),
  });

  if (insertError) {
    if (isUniqueViolation(insertError)) {
      return {
        added: false,
        sourceName: normalizedName,
        sourceUrl: normalizedUrl,
      };
    }
    throw new Error(
      `Failed to insert data_sources provenance: ${insertError.message}`
    );
  }

  return {
    added: true,
    sourceName: normalizedName,
    sourceUrl: normalizedUrl,
  };
}
