import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  discoverFoundersForStartupWithClient,
  type DiscoverFoundersResult,
} from "./discover-core";
import type { ExtractFoundersOptions } from "./extract";

export {
  FounderDiscoveryError,
  type DiscoverFoundersResult,
} from "./discover-core";

/**
 * Server-only entrypoint to discover and persist founders for a startup
 * using the Supabase service-role admin client.
 */
export async function discoverFoundersForStartup(
  startupId: string,
  options: ExtractFoundersOptions & { collectedAt?: string } = {}
): Promise<DiscoverFoundersResult> {
  const adminClient = createAdminClient();
  return discoverFoundersForStartupWithClient(adminClient, startupId, options);
}
