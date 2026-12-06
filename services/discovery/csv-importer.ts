import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  importStartupsFromCsvWithClient,
  runCsvDiscoveryImportJobWithClient,
  type CsvImportSummary,
  type ImportCsvOptions,
  type RunCsvJobInput,
  type RunCsvJobResult,
} from "./csv-importer-core";

export {
  CsvFormatError,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  SUPPORTED_CSV_COLUMNS,
  type CsvImportRowError,
  type CsvImportSummary,
  type RunCsvJobInput,
  type RunCsvJobResult,
} from "./csv-importer-core";

/**
 * Server-only entrypoint to import startups from CSV text using the admin client.
 */
export async function importStartupsFromCsv(
  csvText: string,
  options: ImportCsvOptions = {}
): Promise<CsvImportSummary> {
  const adminClient = createAdminClient();
  return importStartupsFromCsvWithClient(adminClient, csvText, options);
}

/**
 * Server-only entrypoint to execute a tracked `discovery_jobs` CSV import.
 */
export async function runCsvDiscoveryImportJob(
  input: RunCsvJobInput
): Promise<RunCsvJobResult> {
  const adminClient = createAdminClient();
  return runCsvDiscoveryImportJobWithClient(adminClient, input);
}
