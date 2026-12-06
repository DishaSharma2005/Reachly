import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database.types";
import {
  upsertStartupWithClient,
  type StartupPersistenceClient,
} from "../company-extraction/deduplicate-core";
import { normalizeStartupRecord } from "../company-extraction/normalize";
import {
  validateCsvStartupRecord,
  type StartupValidationError,
} from "../company-extraction/schema";

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CSV_ROWS = 1000;

export const SUPPORTED_CSV_COLUMNS = [
  "name",
  "website",
  "description",
  "industry",
  "location",
  "funding_stage",
  "source_name",
  "source_url",
] as const;

export type SupportedCsvColumn = (typeof SUPPORTED_CSV_COLUMNS)[number];

export interface CsvImportRowError {
  row: number;
  name: string | null;
  errors: StartupValidationError[];
}

export interface CsvImportSummary {
  total_rows: number;
  processed: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: CsvImportRowError[];
}

export class CsvFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvFormatError";
  }
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/**
 * Parses UTF-8 CSV text (with optional BOM, quoted fields, embedded commas,
 * escaped quotes `""`, and CRLF/LF newlines) into a 2D array of string cells.
 */
export function parseCsvMatrix(rawCsv: string): string[][] {
  const input = rawCsv.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentField.length > 0) {
        throw new CsvFormatError(
          "Unexpected quote character inside unquoted CSV field."
        );
      }
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (input[i + 1] === "\n") {
        i++;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    throw new CsvFormatError("Unterminated quoted field in CSV input.");
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

function isBlankRow(row: string[]): boolean {
  return row.every((cell) => cell.trim().length === 0);
}

export interface ParseCsvRecordsResult {
  records: Array<{ rowNumber: number; data: Record<string, string> }>;
}

/**
 * Parses CSV text into keyed row objects using normalized header names.
 */
export function parseStartupCsvRecords(csvText: string): ParseCsvRecordsResult {
  const byteLength = Buffer.byteLength(csvText, "utf8");
  if (byteLength === 0 || csvText.replace(/^\uFEFF/, "").trim().length === 0) {
    throw new CsvFormatError("CSV file is empty.");
  }
  if (byteLength > MAX_CSV_BYTES) {
    throw new CsvFormatError(
      `CSV file exceeds maximum allowed size of ${MAX_CSV_BYTES} bytes.`
    );
  }

  const matrix = parseCsvMatrix(csvText);
  const nonBlankRows = matrix
    .map((cells, idx) => ({ cells, lineNumber: idx + 1 }))
    .filter(({ cells }) => !isBlankRow(cells));

  if (nonBlankRows.length === 0) {
    throw new CsvFormatError("CSV file contains no header row.");
  }

  const headerRow = nonBlankRows[0].cells.map(normalizeHeader);
  if (!headerRow.includes("name")) {
    throw new CsvFormatError(
      'CSV header must include a required "name" column.'
    );
  }

  const dataRows = nonBlankRows.slice(1);
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new CsvFormatError(
      `CSV contains ${dataRows.length} rows, exceeding the limit of ${MAX_CSV_ROWS} rows per import.`
    );
  }

  const records = dataRows.map(({ cells, lineNumber }) => {
    const record: Record<string, string> = {};
    for (let col = 0; col < headerRow.length; col++) {
      const key = headerRow[col];
      if (!key) continue;
      if ((SUPPORTED_CSV_COLUMNS as readonly string[]).includes(key)) {
        record[key] = cells[col] ?? "";
      }
    }
    return { rowNumber: lineNumber, data: record };
  });

  return { records };
}

export interface ImportCsvOptions {
  collectedAt?: string;
}

/**
 * Validates, normalizes, deduplicates, and persists startup rows from CSV text.
 * Invalid rows are recorded in `errors` without aborting valid rows.
 */
export async function importStartupsFromCsvWithClient(
  client: StartupPersistenceClient,
  csvText: string,
  options: ImportCsvOptions = {}
): Promise<CsvImportSummary> {
  const collectedAt = options.collectedAt ?? new Date().toISOString();
  const { records } = parseStartupCsvRecords(csvText);

  const summary: CsvImportSummary = {
    total_rows: records.length,
    processed: 0,
    inserted: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  for (const { rowNumber, data } of records) {
    const rawName = data.name?.trim() ? data.name.trim() : null;
    const validation = validateCsvStartupRecord(data);

    if (!validation.success) {
      summary.failed++;
      summary.errors.push({
        row: rowNumber,
        name: rawName,
        errors: validation.errors,
      });
      continue;
    }

    try {
      const normalized = normalizeStartupRecord(validation.data);
      const result = await upsertStartupWithClient(client, normalized, {
        collectedAt,
      });

      summary.processed++;
      if (result.action === "inserted") summary.inserted++;
      else if (result.action === "updated") summary.updated++;
      else summary.skipped++;
    } catch (err) {
      summary.failed++;
      summary.errors.push({
        row: rowNumber,
        name: rawName,
        errors: [
          {
            field: "persistence",
            message:
              err instanceof Error
                ? err.message
                : "Failed to persist startup record.",
          },
        ],
      });
    }
  }

  return summary;
}

export type DiscoveryJobClient = Pick<SupabaseClient<Database>, "from">;

export interface RunCsvJobInput {
  userId: string;
  fileName: string;
  fileSizeBytes: number;
  csvText: string;
  collectedAt?: string;
}

export interface RunCsvJobResult {
  jobId: string;
  status: "completed" | "failed";
  summary: CsvImportSummary | null;
  errorMessage: string | null;
}

function buildJobMetadata(
  input: RunCsvJobInput,
  summary?: CsvImportSummary
): Json {
  return {
    source: "csv_import",
    file_name: input.fileName,
    file_size_bytes: input.fileSizeBytes,
    ...(summary
      ? {
          total_rows: summary.total_rows,
          processed: summary.processed,
          inserted: summary.inserted,
          updated: summary.updated,
          skipped: summary.skipped,
          failed: summary.failed,
        }
      : {}),
  };
}

/**
 * Runs a tracked `discovery_jobs` lifecycle (pending -> running -> completed/failed)
 * around a CSV import.
 */
export async function runCsvDiscoveryImportJobWithClient(
  client: DiscoveryJobClient,
  input: RunCsvJobInput
): Promise<RunCsvJobResult> {
  const { data: createdJob, error: createError } = await client
    .from("discovery_jobs")
    .insert({
      user_id: input.userId,
      job_type: "csv_import",
      status: "pending",
      filters: buildJobMetadata(input),
      records_found: 0,
    })
    .select("id")
    .single();

  if (createError || !createdJob) {
    throw new Error(
      `Failed to create discovery job: ${createError?.message ?? "Unknown error"}`
    );
  }

  const jobId = (createdJob as { id: string }).id;

  const { error: runningError } = await client
    .from("discovery_jobs")
    .update({ status: "running" })
    .eq("id", jobId);

  if (runningError) {
    throw new Error(
      `Failed to transition discovery job to running: ${runningError.message}`
    );
  }

  try {
    const summary = await importStartupsFromCsvWithClient(
      client,
      input.csvText,
      { collectedAt: input.collectedAt }
    );

    const recordsFound = summary.inserted + summary.updated;
    const allRowsFailed =
      summary.total_rows > 0 && summary.processed === 0 && summary.failed > 0;

    const finalStatus = allRowsFailed ? "failed" : "completed";
    const errorMessage = allRowsFailed
      ? `All ${summary.failed} CSV rows failed validation or persistence.`
      : null;

    const { error: finalizeError } = await client
      .from("discovery_jobs")
      .update({
        status: finalStatus,
        records_found: recordsFound,
        filters: buildJobMetadata(input, summary),
        error_message: errorMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    if (finalizeError) {
      throw new Error(
        `Failed to finalize discovery job: ${finalizeError.message}`
      );
    }

    return {
      jobId,
      status: finalStatus,
      summary,
      errorMessage,
    };
  } catch (err) {
    const safeMessage =
      err instanceof CsvFormatError
        ? err.message
        : "CSV import failed due to an internal processing error.";

    await client
      .from("discovery_jobs")
      .update({
        status: "failed",
        error_message: safeMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    if (err instanceof CsvFormatError) {
      return {
        jobId,
        status: "failed",
        summary: null,
        errorMessage: safeMessage,
      };
    }

    throw err;
  }
}
