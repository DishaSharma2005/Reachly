import { z } from "zod";
import type { StartupValidationError } from "@/services/company-extraction/schema";

export const CONNECTOR_IDS = [
  "web_search",
  "wikidata",
  "yc_oss",
  "github",
] as const;
export type ConnectorId = (typeof CONNECTOR_IDS)[number];

export const connectorIdSchema = z.enum(CONNECTOR_IDS);

export const connectorSearchParamsSchema = z.object({
  query: z.string().trim().max(100).optional(),
  industry: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(50).optional().default(25),
  page: z.number().int().min(1).max(20).optional().default(1),
});

export type ConnectorSearchParams = z.input<typeof connectorSearchParamsSchema>;
export type NormalizedConnectorSearchParams = z.output<
  typeof connectorSearchParamsSchema
>;

export interface StandardizedStartupCandidate {
  name: string;
  website: string | null;
  description: string | null;
  industry: string | null;
  location: string | null;
  funding_stage: string | null;
  source_name: string;
  source_url: string;
  collected_at: string;
}

export interface ConnectorRejectedRecord {
  rawIndex: number;
  name: string | null;
  errors: StartupValidationError[];
}

export interface ConnectorFetchResult {
  connectorId: ConnectorId;
  sourceName: string;
  fetchedCount: number;
  records: StandardizedStartupCandidate[];
  rejectedRecords: ConnectorRejectedRecord[];
  hasMore: boolean;
  nextPage: number | null;
}

export interface ConnectorFetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  collectedAt?: string;
}

export interface StartupConnector {
  readonly id: ConnectorId;
  readonly sourceName: string;
  readonly officialUrl: string;
  readonly rateLimitNote: string;
  fetchStartups(
    params: ConnectorSearchParams,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorFetchResult>;
}

export type ConnectorErrorCode =
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "HTTP_ERROR"
  | "INVALID_JSON"
  | "MALFORMED_RESPONSE";

export class ConnectorError extends Error {
  readonly code: ConnectorErrorCode;
  readonly connectorId: ConnectorId;
  readonly statusCode: number | null;
  readonly retryAfterSeconds: number | null;

  constructor(options: {
    message: string;
    code: ConnectorErrorCode;
    connectorId: ConnectorId;
    statusCode?: number | null;
    retryAfterSeconds?: number | null;
  }) {
    super(options.message);
    this.name = "ConnectorError";
    this.code = options.code;
    this.connectorId = options.connectorId;
    this.statusCode = options.statusCode ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}
