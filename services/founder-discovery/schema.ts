import { z } from "zod";
import { normalizeWhitespace } from "@/services/company-extraction/normalize";
import { isValidHttpUrl } from "@/services/company-extraction/schema";

export function normalizeLinkedInUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) {
      return null;
    }
    if (!parsed.pathname.toLowerCase().startsWith("/in/")) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return `https://www.linkedin.com${cleanPath}`;
  } catch {
    return null;
  }
}

export const founderCandidateSchema = z.object({
  full_name: z
    .string()
    .transform((v) => normalizeWhitespace(v) ?? "")
    .refine((v) => v.length >= 2 && v.length <= 120, {
      message: "Founder full_name must be between 2 and 120 characters.",
    }),
  designation: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  linkedin_url: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      if (!v || !v.trim()) return null;
      return normalizeLinkedInUrl(v);
    }),
  source_url: z
    .string()
    .trim()
    .refine(isValidHttpUrl, {
      message: "source_url must be a valid http(s) URL.",
    }),
  source_name: z.string().trim().min(1).max(120).optional(),
  source_confidence: z
    .number()
    .min(0)
    .max(1)
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

export type FounderCandidateInput = z.input<typeof founderCandidateSchema>;
export type ValidatedFounderCandidate = z.output<typeof founderCandidateSchema>;
