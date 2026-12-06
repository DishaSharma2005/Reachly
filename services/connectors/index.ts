/**
 * External connectors module.
 * Houses adapters for permitted public startup data sources.
 */

export {
  CONNECTOR_IDS,
  ConnectorError,
  connectorIdSchema,
  connectorSearchParamsSchema,
  type ConnectorErrorCode,
  type ConnectorFetchOptions,
  type ConnectorFetchResult,
  type ConnectorId,
  type ConnectorRejectedRecord,
  type ConnectorSearchParams,
  type NormalizedConnectorSearchParams,
  type StandardizedStartupCandidate,
  type StartupConnector,
} from "./types";

export {
  DEFAULT_CONNECTOR_TIMEOUT_MS,
  fetchJsonWithTimeout,
  parseRetryAfterSeconds,
} from "./http";

export {
  getConnector,
  isSupportedConnectorId,
  listConnectors,
} from "./registry";

export { buildWikidataSparqlQuery, wikidataConnector } from "./wikidata";
export { ycOssConnector } from "./yc-oss";
export { buildGitHubSearchQuery, githubConnector } from "./github";
