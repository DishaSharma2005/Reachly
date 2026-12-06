import { ConnectorError, type ConnectorId } from "./types";

export const DEFAULT_CONNECTOR_TIMEOUT_MS = 15_000;

export function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const asInteger = Number(trimmed);
  if (Number.isFinite(asInteger) && asInteger >= 0) {
    return Math.ceil(asInteger);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diffSeconds = Math.ceil((parsedDate - Date.now()) / 1000);
    return diffSeconds > 0 ? diffSeconds : 0;
  }

  return null;
}

export interface FetchJsonOptions {
  connectorId: ConnectorId;
  url: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Fetches JSON from a permitted public endpoint with timeout, rate-limit,
 * HTTP error, and invalid JSON handling. Does not perform aggressive retries.
 */
export async function fetchJsonWithTimeout(
  options: FetchJsonOptions
): Promise<{ data: unknown; headers: Headers }> {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECTOR_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(options.url, {
      method: "GET",
      headers: options.headers,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.message.toLowerCase().includes("abort"));
    if (isAbort) {
      throw new ConnectorError({
        message: `Request to ${options.connectorId} timed out after ${timeoutMs}ms.`,
        code: "TIMEOUT",
        connectorId: options.connectorId,
      });
    }
    throw new ConnectorError({
      message: `Network error while contacting ${options.connectorId}: ${
        err instanceof Error ? err.message : "Unknown network failure"
      }`,
      code: "NETWORK_ERROR",
      connectorId: options.connectorId,
    });
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 429) {
    const retryAfter = parseRetryAfterSeconds(
      response.headers.get("retry-after")
    );
    throw new ConnectorError({
      message: `Rate limit exceeded (HTTP 429) from ${options.connectorId}.`,
      code: "RATE_LIMITED",
      connectorId: options.connectorId,
      statusCode: 429,
      retryAfterSeconds: retryAfter,
    });
  }

  // GitHub returns 403 with x-ratelimit-remaining: 0 when rate limited
  if (
    response.status === 403 &&
    response.headers.get("x-ratelimit-remaining") === "0"
  ) {
    const resetEpoch = Number(response.headers.get("x-ratelimit-reset"));
    const retryAfter =
      Number.isFinite(resetEpoch) && resetEpoch > 0
        ? Math.max(0, Math.ceil(resetEpoch - Date.now() / 1000))
        : parseRetryAfterSeconds(response.headers.get("retry-after"));

    throw new ConnectorError({
      message: `Rate limit quota exhausted (HTTP 403) from ${options.connectorId}.`,
      code: "RATE_LIMITED",
      connectorId: options.connectorId,
      statusCode: 403,
      retryAfterSeconds: retryAfter,
    });
  }

  if (!response.ok) {
    throw new ConnectorError({
      message: `HTTP ${response.status} error from ${options.connectorId}.`,
      code: "HTTP_ERROR",
      connectorId: options.connectorId,
      statusCode: response.status,
    });
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ConnectorError({
      message: `Invalid JSON response received from ${options.connectorId}.`,
      code: "INVALID_JSON",
      connectorId: options.connectorId,
      statusCode: response.status,
    });
  }

  return { data, headers: response.headers };
}
