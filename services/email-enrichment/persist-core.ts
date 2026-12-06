import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  verifyDomainMx,
  type MxResolver,
} from "@/services/email-verification/mx";
import { generateFounderEmailCandidates } from "./generate";

type FounderEmailRow = Database["public"]["Tables"]["founder_emails"]["Row"];

export type EmailEnrichmentClient = Pick<SupabaseClient<Database>, "from">;

export class EmailEnrichmentError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "EmailEnrichmentError";
    this.statusCode = statusCode;
  }
}

export interface EnrichFounderEmailsResult {
  founderId: string;
  founderName: string;
  domain: string | null;
  hasMx: boolean;
  mxRecords: string[];
  emails: FounderEmailRow[];
}

/**
 * Generates candidate email patterns for a founder, verifies the startup
 * domain's DNS MX records, and persists results to `founder_emails`.
 */
export async function enrichFounderEmailsWithClient(
  client: EmailEnrichmentClient,
  founderId: string,
  options: { mxResolver?: MxResolver } = {}
): Promise<EnrichFounderEmailsResult> {
  const { data: founder, error: founderErr } = await client
    .from("founders")
    .select("id, full_name, startup_id")
    .eq("id", founderId)
    .maybeSingle();

  if (founderErr) {
    throw new Error(`Failed to load founder: ${founderErr.message}`);
  }
  if (!founder) {
    throw new EmailEnrichmentError("Founder not found.", 404);
  }

  const { data: startup, error: startupErr } = await client
    .from("startups")
    .select("id, name, website")
    .eq("id", founder.startup_id)
    .maybeSingle();

  if (startupErr) {
    throw new Error(`Failed to load startup: ${startupErr.message}`);
  }
  if (!startup?.website) {
    throw new EmailEnrichmentError(
      "Startup has no website domain for email pattern generation.",
      422
    );
  }

  const candidates = generateFounderEmailCandidates(
    founder.full_name,
    startup.website
  );
  if (candidates.length === 0) {
    throw new EmailEnrichmentError(
      "Could not generate email patterns from founder name and website.",
      422
    );
  }

  const mxResult = await verifyDomainMx(startup.website, options.mxResolver);
  const verificationStatus = mxResult.hasMx ? "mx_valid" : "mx_missing";

  const rowsToUpsert: Database["public"]["Tables"]["founder_emails"]["Insert"][] =
    candidates.map((c) => ({
      founder_id: founder.id,
      email: c.email,
      discovery_source: `pattern:${c.pattern}`,
      verification_status: verificationStatus,
      verification_date: mxResult.checkedAt,
      confidence: mxResult.hasMx
        ? Math.min(0.85, Number((c.baseConfidence + 0.1).toFixed(2)))
        : 0.15,
    }));

  const { data: savedEmails, error: upsertErr } = await client
    .from("founder_emails")
    .upsert(rowsToUpsert, { onConflict: "founder_id,email" })
    .select("*");

  if (upsertErr) {
    throw new Error(`Failed to save founder emails: ${upsertErr.message}`);
  }

  return {
    founderId: founder.id,
    founderName: founder.full_name,
    domain: mxResult.domain,
    hasMx: mxResult.hasMx,
    mxRecords: mxResult.mxRecords,
    emails: (savedEmails ?? []) as FounderEmailRow[],
  };
}
