import { resolveMx } from "node:dns/promises";
import { normalizeDomain } from "@/services/company-extraction/normalize";

export interface DomainMxResult {
  domain: string;
  hasMx: boolean;
  mxRecords: string[];
  checkedAt: string;
}

export type MxResolver = (domain: string) => Promise<Array<{ exchange: string; priority: number }>>;

/**
 * Verifies whether a startup's domain has active DNS MX mail records.
 * Uses Node's built-in DNS resolver ($0 cost, no external API keys).
 */
export async function verifyDomainMx(
  websiteOrDomain: string,
  resolver: MxResolver = resolveMx
): Promise<DomainMxResult> {
  const domain = normalizeDomain(websiteOrDomain) ?? websiteOrDomain.trim().toLowerCase();
  const checkedAt = new Date().toISOString();

  if (!domain || !domain.includes(".")) {
    return { domain, hasMx: false, mxRecords: [], checkedAt };
  }

  try {
    const records = await resolver(domain);
    const sorted = [...records]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => r.exchange)
      .filter(Boolean);

    return {
      domain,
      hasMx: sorted.length > 0,
      mxRecords: sorted,
      checkedAt,
    };
  } catch {
    return {
      domain,
      hasMx: false,
      mxRecords: [],
      checkedAt,
    };
  }
}
