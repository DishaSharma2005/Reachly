import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database.types";
import { upsertStartupWithClient } from "@/services/company-extraction/deduplicate-core";
import { normalizeStartupRecord } from "@/services/company-extraction/normalize";
import type { StartupValidationError } from "@/services/company-extraction/schema";
import { getConnector } from "@/services/connectors/registry";
import {
  ConnectorError,
  type ConnectorFetchOptions,
  type ConnectorId,
  type ConnectorSearchParams,
} from "@/services/connectors/types";

export type ConnectorDiscoveryClient = Pick<SupabaseClient<Database>, "from">;

export interface ConnectorDiscoveryRowError {
  index: number;
  name: string | null;
  errors: StartupValidationError[];
}

export interface RunConnectorDiscoveryInput {
  userId: string;
  connectorId: ConnectorId;
  params: ConnectorSearchParams;
  fetchOptions?: ConnectorFetchOptions;
}

export interface RunConnectorDiscoveryResult {
  status: "completed" | "failed";
  connectorId: ConnectorId;
  sourceName: string;
  totalFetched: number;
  validRecords: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: ConnectorDiscoveryRowError[];
  discoveryJobId: string;
  hasMore: boolean;
  nextPage: number | null;
  errorMessage: string | null;
}

function buildConnectorJobFilters(
  connectorId: ConnectorId,
  params: ConnectorSearchParams,
  summary?: {
    totalFetched: number;
    validRecords: number;
    inserted: number;
    updated: number;
    skipped: number;
    failed: number;
  }
): Json {
  return {
    connector_id: connectorId,
    query: params.query ?? null,
    industry: params.industry ?? null,
    location: params.location ?? null,
    limit: params.limit ?? 25,
    page: params.page ?? 1,
    ...(summary ? summary : {}),
  };
}

/**
 * Executes a tracked `discovery_jobs` run for an approved public connector,
 * reusing Phase A validation, normalization, deduplication, and provenance.
 */
export async function runConnectorDiscoveryJobWithClient(
  client: ConnectorDiscoveryClient,
  input: RunConnectorDiscoveryInput
): Promise<RunConnectorDiscoveryResult> {
  const connector = getConnector(input.connectorId);

  const { data: createdJob, error: createError } = await client
    .from("discovery_jobs")
    .insert({
      user_id: input.userId,
      job_type: `connector_${input.connectorId}`,
      status: "pending",
      filters: buildConnectorJobFilters(input.connectorId, input.params),
      records_found: 0,
    })
    .select("id")
    .single();

  if (createError || !createdJob) {
    throw new Error(
      `Failed to create discovery job: ${createError?.message ?? "Unknown error"}`
    );
  }

  const jobId = (createdJob as { id: string }).id;

  const { error: runningError } = await client
    .from("discovery_jobs")
    .update({ status: "running" })
    .eq("id", jobId);

  if (runningError) {
    throw new Error(
      `Failed to transition discovery job to running: ${runningError.message}`
    );
  }

  try {
    const fetchResult = await connector.fetchStartups(
      input.params,
      input.fetchOptions
    );

    const errors: ConnectorDiscoveryRowError[] =
      fetchResult.rejectedRecords.map((rej) => ({
        index: rej.rawIndex,
        name: rej.name,
        errors: rej.errors,
      }));

    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    let persistenceFailed = 0;

    for (let i = 0; i < fetchResult.records.length; i++) {
      const candidate = fetchResult.records[i];
      try {
        const normalized = normalizeStartupRecord(candidate);
        const upsertResult = await upsertStartupWithClient(client, normalized, {
          collectedAt: candidate.collected_at,
        });

        if (upsertResult.action === "inserted") inserted++;
        else if (upsertResult.action === "updated") updated++;
        else skipped++;
      } catch (err) {
        persistenceFailed++;
        errors.push({
          index: i,
          name: candidate.name,
          errors: [
            {
              field: "persistence",
              message:
                err instanceof Error
                  ? err.message
                  : "Failed to persist startup record.",
            },
          ],
        });
      }
    }

    const validRecords = fetchResult.records.length;
    const failed = fetchResult.rejectedRecords.length + persistenceFailed;
    const recordsFound = inserted + updated;
    const allFailed =
      fetchResult.fetchedCount > 0 &&
      inserted + updated + skipped === 0 &&
      failed > 0;

    const finalStatus = allFailed ? "failed" : "completed";
    const errorMessage = allFailed
      ? `All ${failed} fetched records from ${connector.sourceName} failed validation or persistence.`
      : null;

    const { error: finalizeError } = await client
      .from("discovery_jobs")
      .update({
        status: finalStatus,
        records_found: recordsFound,
        filters: buildConnectorJobFilters(input.connectorId, input.params, {
          totalFetched: fetchResult.fetchedCount,
          validRecords,
          inserted,
          updated,
          skipped,
          failed,
        }),
        error_message: errorMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    if (finalizeError) {
      throw new Error(
        `Failed to finalize discovery job: ${finalizeError.message}`
      );
    }

    return {
      status: finalStatus,
      connectorId: input.connectorId,
      sourceName: connector.sourceName,
      totalFetched: fetchResult.fetchedCount,
      validRecords,
      inserted,
      updated,
      skipped,
      failed,
      errors,
      discoveryJobId: jobId,
      hasMore: fetchResult.hasMore,
      nextPage: fetchResult.nextPage,
      errorMessage,
    };
  } catch (err) {
    const safeMessage =
      err instanceof ConnectorError
        ? err.message
        : "Connector discovery failed due to an internal processing error.";

    await client
      .from("discovery_jobs")
      .update({
        status: "failed",
        error_message: safeMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    throw err;
  }
}
