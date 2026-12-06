import { z } from "zod";
import {
  CONNECTOR_IDS,
  ConnectorError,
  connectorIdSchema,
  connectorSearchParamsSchema,
  type ConnectorId,
  type ConnectorSearchParams,
} from "@/services/connectors/types";
import type {
  RunConnectorDiscoveryInput,
  RunConnectorDiscoveryResult,
} from "@/services/discovery/connector-runner-core";

export const runDiscoveryRequestSchema = z
  .object({
    connectorId: connectorIdSchema,
    query: connectorSearchParamsSchema.shape.query,
    industry: connectorSearchParamsSchema.shape.industry,
    location: connectorSearchParamsSchema.shape.location,
    limit: connectorSearchParamsSchema.shape.limit,
    page: connectorSearchParamsSchema.shape.page,
  })
  .strict();

export interface RunDiscoveryAuthResult {
  userId: string | null;
}

export interface RunDiscoveryHandlerDeps {
  authenticate: () => Promise<RunDiscoveryAuthResult>;
  runConnectorJob: (
    input: RunConnectorDiscoveryInput
  ) => Promise<RunConnectorDiscoveryResult>;
}

export interface RunDiscoveryHttpResponse {
  status: number;
  headers?: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * Framework-agnostic handler for POST /api/discovery/run.
 * Enforces authentication, strict connector ID allowlist, and Zod parameter validation.
 */
export async function handleRunDiscoveryRequest(
  request: Request,
  deps: RunDiscoveryHandlerDeps
): Promise<RunDiscoveryHttpResponse> {
  const auth = await deps.authenticate();
  if (!auth.userId) {
    return {
      status: 401,
      body: { error: "Authentication required." },
    };
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      status: 400,
      body: { error: "Request body must be valid JSON." },
    };
  }

  const parsed = runDiscoveryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid discovery request parameters.",
        supportedConnectors: CONNECTOR_IDS,
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      },
    };
  }

  const connectorId: ConnectorId = parsed.data.connectorId;
  const params: ConnectorSearchParams = {
    query: parsed.data.query,
    industry: parsed.data.industry,
    location: parsed.data.location,
    limit: parsed.data.limit,
    page: parsed.data.page,
  };

  try {
    const result = await deps.runConnectorJob({
      userId: auth.userId,
      connectorId,
      params,
    });

    return {
      status: 200,
      body: {
        status: result.status,
        connectorId: result.connectorId,
        sourceName: result.sourceName,
        totalFetched: result.totalFetched,
        validRecords: result.validRecords,
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        failed: result.failed,
        errors: result.errors,
        discoveryJobId: result.discoveryJobId,
        hasMore: result.hasMore,
        nextPage: result.nextPage,
      },
    };
  } catch (err) {
    if (err instanceof ConnectorError) {
      if (err.code === "RATE_LIMITED") {
        const headers: Record<string, string> = {};
        if (err.retryAfterSeconds !== null) {
          headers["Retry-After"] = String(err.retryAfterSeconds);
        }
        return {
          status: 429,
          headers,
          body: {
            error: err.message,
            code: err.code,
            connectorId: err.connectorId,
            retryAfterSeconds: err.retryAfterSeconds,
          },
        };
      }

      if (err.code === "TIMEOUT") {
        return {
          status: 504,
          body: {
            error: err.message,
            code: err.code,
            connectorId: err.connectorId,
          },
        };
      }

      return {
        status: 502,
        body: {
          error: err.message,
          code: err.code,
          connectorId: err.connectorId,
        },
      };
    }

    return {
      status: 500,
      body: { error: "Failed to run public source discovery." },
    };
  }
}
