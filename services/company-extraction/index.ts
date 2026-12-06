/**
 * Company extraction module.
 * Parses, validates, and normalizes startup metadata.
 */

export {
  DEFAULT_CSV_SOURCE_NAME,
  csvStartupRecordSchema,
  isValidHttpUrl,
  isValidWebsiteInput,
  startupRecordSchema,
  validateCsvStartupRecord,
  validateStartupRecord,
  type StartupRecordInput,
  type StartupValidationError,
  type StartupValidationResult,
  type ValidatedStartupRecord,
} from "./schema";

export {
  normalizeDomain,
  normalizeStartupRecord,
  normalizeWebsiteUrl,
  normalizeWhitespace,
  type NormalizedStartupRecord,
} from "./normalize";
