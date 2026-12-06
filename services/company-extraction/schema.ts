import { z } from "zod";

function emptyToNull(value: unknown): unknown {
  if (typeof value !== "string") {
    return value ?? null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Validates an http(s) URL or bare domain (e.g. "acme.in" or "https://www.acme.in/about").
 */
export function isValidWebsiteInput(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }

  const hasHttpScheme = /^https?:\/\//i.test(trimmed);
  const hasOtherScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);

  if (!hasHttpScheme && hasOtherScheme) {
    return false;
  }

  try {
    const parsed = new URL(hasHttpScheme ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return (
      parsed.hostname.length > 0 &&
      parsed.hostname.includes(".") &&
      !parsed.hostname.startsWith(".") &&
      !parsed.hostname.endsWith(".")
    );
  } catch {
    return false;
  }
}

/**
 * Validates a full http(s) URL (used for source_url provenance links).
 */
export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed) || !/^https?:\/\//i.test(trimmed)) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0 &&
      parsed.hostname.includes(".") &&
      !parsed.hostname.startsWith(".") &&
      !parsed.hostname.endsWith(".")
    );
  } catch {
    return false;
  }
}

const optionalTrimmedString = z.preprocess(
  emptyToNull,
  z.string().nullable().optional().transform((v) => v ?? null)
);

const optionalWebsiteSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .refine(isValidWebsiteInput, {
      message: "Website must be a valid http(s) URL or domain name.",
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null)
);

const optionalSourceUrlSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .refine(isValidHttpUrl, {
      message: "Source URL must be a valid http(s) URL.",
    })
    .nullable()
    .optional()
    .transform((v) => v ?? null)
);

export const startupRecordSchema = z.object({
  name: z
    .string({ error: "Startup name is required." })
    .trim()
    .min(1, "Startup name is required."),
  website: optionalWebsiteSchema,
  description: optionalTrimmedString,
  industry: optionalTrimmedString,
  location: optionalTrimmedString,
  funding_stage: optionalTrimmedString,
  source_name: optionalTrimmedString,
  source_url: optionalSourceUrlSchema,
});

export const DEFAULT_CSV_SOURCE_NAME = "CSV import";

export const csvStartupRecordSchema = startupRecordSchema.extend({
  source_name: z.preprocess(
    emptyToNull,
    z
      .string()
      .nullable()
      .optional()
      .transform((v) => v ?? DEFAULT_CSV_SOURCE_NAME)
  ),
  source_url: z.preprocess(
    emptyToNull,
    z
      .string({
        error: "Source URL is required and must be a valid http(s) URL.",
      })
      .refine(isValidHttpUrl, {
        message: "Source URL must be a valid http(s) URL.",
      })
  ),
});

export interface StartupRecordInput {
  name: string;
  website?: string | null;
  description?: string | null;
  industry?: string | null;
  location?: string | null;
  funding_stage?: string | null;
  source_name?: string | null;
  source_url?: string | null;
}

export type ValidatedStartupRecord = z.output<typeof startupRecordSchema>;
export type ValidatedCsvStartupRecord = z.output<typeof csvStartupRecordSchema>;

export interface StartupValidationError {
  field: string;
  message: string;
}

export type StartupValidationResult =
  | { success: true; data: ValidatedStartupRecord }
  | { success: false; errors: StartupValidationError[] };

export type CsvStartupValidationResult =
  | { success: true; data: ValidatedCsvStartupRecord }
  | { success: false; errors: StartupValidationError[] };

/**
 * Validates an unknown startup payload using the general schema (source_url optional).
 */
export function validateStartupRecord(
  input: unknown
): StartupValidationResult {
  const parsed = startupRecordSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data };
  }

  return {
    success: false,
    errors: parsed.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "record",
      message: issue.message,
    })),
  };
}

/**
 * Validates a CSV startup import row, requiring a valid http(s) source_url
 * and defaulting omitted source_name to "CSV import".
 */
export function validateCsvStartupRecord(
  input: unknown
): CsvStartupValidationResult {
  const parsed = csvStartupRecordSchema.safeParse(input);
  if (parsed.success) {
    return { success: true, data: parsed.data };
  }

  return {
    success: false,
    errors: parsed.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : "record",
      message: issue.message,
    })),
  };
}
