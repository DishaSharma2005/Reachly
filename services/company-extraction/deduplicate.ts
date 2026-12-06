import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { NormalizedStartupRecord } from "./normalize";
import {
  upsertStartupWithClient,
  type UpsertStartupOptions,
  type UpsertStartupResult,
} from "./deduplicate-core";

export type {
  UpsertStartupAction,
  UpsertStartupOptions,
  UpsertStartupResult,
} from "./deduplicate-core";

/**
 * Server-only entrypoint to deduplicate and persist a normalized startup record
 * using the Supabase service-role admin client.
 */
export async function upsertStartup(
  record: NormalizedStartupRecord,
  options: UpsertStartupOptions = {}
): Promise<UpsertStartupResult> {
  const adminClient = createAdminClient();
  return upsertStartupWithClient(adminClient, record, options);
}
