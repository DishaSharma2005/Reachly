import { githubConnector } from "./github";
import {
  CONNECTOR_IDS,
  type ConnectorId,
  type StartupConnector,
} from "./types";
import { webSearchConnector } from "./web-search";
import { wikidataConnector } from "./wikidata";
import { ycOssConnector } from "./yc-oss";

const CONNECTOR_REGISTRY: Record<ConnectorId, StartupConnector> = {
  web_search: webSearchConnector,
  wikidata: wikidataConnector,
  yc_oss: ycOssConnector,
  github: githubConnector,
};

export function isSupportedConnectorId(value: string): value is ConnectorId {
  return (CONNECTOR_IDS as readonly string[]).includes(value);
}

export function getConnector(connectorId: ConnectorId): StartupConnector {
  return CONNECTOR_REGISTRY[connectorId];
}

export function listConnectors(): StartupConnector[] {
  return CONNECTOR_IDS.map((id) => CONNECTOR_REGISTRY[id]);
}
