import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  computeMatchesForUserWithClient,
  recalculateAndPersistMatchesWithClient,
  type ComputeMatchesResult,
} from "./match-core";

export type { ComputeMatchesResult } from "./match-core";

/**
 * Computes ranked startup matches for the authenticated user (read-only).
 */
export async function computeMatchesForUser(
  userId: string
): Promise<ComputeMatchesResult> {
  const supabase = await createClient();
  return computeMatchesForUserWithClient(supabase, userId);
}

/**
 * Recalculates ranked startup matches and persists founder-level matches
 * via the server-only Supabase admin client.
 */
export async function recalculateAndPersistMatchesForUser(
  userId: string
): Promise<ComputeMatchesResult> {
  const supabase = await createClient();
  const adminClient = createAdminClient();
  return recalculateAndPersistMatchesWithClient(supabase, adminClient, userId);
}
