import { z } from "zod";
import { normalizeWhitespace } from "@/services/company-extraction/normalize";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

export const educationEntrySchema = z.object({
  institution: z
    .string()
    .transform((v) => normalizeWhitespace(v) ?? "")
    .refine((v) => v.length > 0, { message: "Institution is required." }),
  degree: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  field: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  period: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
});

export const experienceEntrySchema = z.object({
  kind: z.enum(["experience", "project"]).default("experience"),
  title: z
    .string()
    .transform((v) => normalizeWhitespace(v) ?? "")
    .refine((v) => v.length > 0, { message: "Title is required." }),
  organization: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  period: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  description: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
});

export const extractedProfileSchema = z.object({
  full_name: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeWhitespace(v)),
  education: z.array(educationEntrySchema).default([]),
  experience: z.array(experienceEntrySchema).default([]),
  skills: z
    .array(
      z
        .string()
        .transform((v) => normalizeWhitespace(v) ?? "")
        .refine((v) => v.length > 0)
    )
    .default([]),
  interests: z
    .array(
      z
        .string()
        .transform((v) => normalizeWhitespace(v) ?? "")
        .refine((v) => v.length > 0)
    )
    .default([]),
});

export type EducationEntry = z.output<typeof educationEntrySchema>;
export type ExperienceEntry = z.output<typeof experienceEntrySchema>;
export type ExtractedProfile = z.output<typeof extractedProfileSchema>;

export interface PdfValidationResult {
  valid: boolean;
  error: string | null;
}

/**
 * Validates that an uploaded file is a non-empty PDF within the 5 MB limit,
 * optionally checking the `%PDF-` magic bytes.
 */
export function validatePdfFile(
  file: { name: string; type: string; size: number },
  bytes?: Uint8Array
): PdfValidationResult {
  const lowerName = file.name.toLowerCase();
  const mime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";

  if (!lowerName.endsWith(".pdf") && mime !== "application/pdf") {
    return { valid: false, error: "Only PDF files (.pdf) are supported." };
  }

  if (mime && mime !== "application/pdf" && mime !== "application/octet-stream") {
    return { valid: false, error: "Invalid file MIME type; expected PDF." };
  }

  if (file.size <= 0) {
    return { valid: false, error: "Uploaded PDF file is empty." };
  }

  if (file.size > MAX_RESUME_BYTES) {
    return {
      valid: false,
      error: "PDF file exceeds the maximum allowed size of 5 MB.",
    };
  }

  if (bytes) {
    if (
      bytes.length < 5 ||
      bytes[0] !== 0x25 || // %
      bytes[1] !== 0x50 || // P
      bytes[2] !== 0x44 || // D
      bytes[3] !== 0x46 || // F
      bytes[4] !== 0x2d // -
    ) {
      return {
        valid: false,
        error: "File content does not appear to be a valid PDF document.",
      };
    }
  }

  return { valid: true, error: null };
}
