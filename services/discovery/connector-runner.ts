import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  runConnectorDiscoveryJobWithClient,
  type RunConnectorDiscoveryInput,
  type RunConnectorDiscoveryResult,
} from "./connector-runner-core";

export type {
  ConnectorDiscoveryRowError,
  RunConnectorDiscoveryInput,
  RunConnectorDiscoveryResult,
} from "./connector-runner-core";

/**
 * Server-only entrypoint to run an approved public source connector job
 * using the Supabase service-role admin client.
 */
export async function runConnectorDiscoveryJob(
  input: RunConnectorDiscoveryInput
): Promise<RunConnectorDiscoveryResult> {
  const adminClient = createAdminClient();
  return runConnectorDiscoveryJobWithClient(adminClient, input);
}
