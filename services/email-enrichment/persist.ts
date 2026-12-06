import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  enrichFounderEmailsWithClient,
  type EnrichFounderEmailsResult,
} from "./persist-core";

export {
  EmailEnrichmentError,
  type EnrichFounderEmailsResult,
} from "./persist-core";

/**
 * Server-only entrypoint to enrich and MX-verify founder emails using
 * the Supabase service-role admin client.
 */
export async function enrichFounderEmails(
  founderId: string
): Promise<EnrichFounderEmailsResult> {
  const adminClient = createAdminClient();
  return enrichFounderEmailsWithClient(adminClient, founderId);
}
