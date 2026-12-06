import { normalizeDomain, normalizeWhitespace } from "@/services/company-extraction/normalize";

export interface EmailPatternCandidate {
  email: string;
  pattern: string;
  baseConfidence: number;
}

function sanitizeNamePart(part: string): string {
  return part
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Generates ordered candidate corporate email patterns from a founder's full name
 * and their startup's website domain. Returns [] if either is invalid.
 */
export function generateFounderEmailCandidates(
  fullName: string,
  websiteUrl: string | null | undefined
): EmailPatternCandidate[] {
  const domain = normalizeDomain(websiteUrl);
  const cleanedName = normalizeWhitespace(fullName);
  if (!domain || !cleanedName) {
    return [];
  }

  const rawParts = cleanedName.split(" ").map(sanitizeNamePart).filter(Boolean);
  if (rawParts.length === 0) {
    return [];
  }

  const first = rawParts[0];
  const last = rawParts.length > 1 ? rawParts[rawParts.length - 1] : "";

  const candidates: EmailPatternCandidate[] = [
    {
      email: `${first}@${domain}`,
      pattern: "first@domain",
      baseConfidence: 0.65,
    },
  ];

  if (last && last !== first) {
    candidates.push(
      {
        email: `${first}.${last}@${domain}`,
        pattern: "first.last@domain",
        baseConfidence: 0.6,
      },
      {
        email: `${first[0]}${last}@${domain}`,
        pattern: "flast@domain",
        baseConfidence: 0.45,
      },
      {
        email: `${first}${last}@${domain}`,
        pattern: "firstlast@domain",
        baseConfidence: 0.35,
      }
    );
  }

  const seen = new Set<string>();
  return candidates.filter((c) => {
    if (seen.has(c.email)) return false;
    seen.add(c.email);
    return true;
  });
}
