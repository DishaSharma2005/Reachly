import {
  MAX_CSV_BYTES,
  type RunCsvJobInput,
  type RunCsvJobResult,
} from "@/services/discovery/csv-importer-core";

const ALLOWED_CSV_MIME_TYPES = new Set([
  "",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
]);

export interface ImportCsvAuthResult {
  userId: string | null;
}

export interface ImportCsvHandlerDeps {
  authenticate: () => Promise<ImportCsvAuthResult>;
  runImportJob: (input: RunCsvJobInput) => Promise<RunCsvJobResult>;
}

export interface ImportCsvHttpResponse {
  status: number;
  body: Record<string, unknown>;
}

function isCsvFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const hasCsvExtension = lowerName.endsWith(".csv");
  const normalizedMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";

  if (!hasCsvExtension && normalizedMime !== "text/csv" && normalizedMime !== "application/csv") {
    return false;
  }

  return ALLOWED_CSV_MIME_TYPES.has(normalizedMime) || hasCsvExtension;
}

/**
 * Framework-agnostic handler for POST /api/discovery/import-csv.
 * Validates authentication, multipart file upload, and delegates persistence
 * to the server-side CSV discovery job runner.
 */
export async function handleImportCsvRequest(
  request: Request,
  deps: ImportCsvHandlerDeps
): Promise<ImportCsvHttpResponse> {
  const auth = await deps.authenticate();
  if (!auth.userId) {
    return {
      status: 401,
      body: { error: "Authentication required." },
    };
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return {
      status: 400,
      body: { error: "Request must be multipart/form-data with a CSV file." },
    };
  }

  const uploaded = formData.get("file");
  if (!(uploaded instanceof File)) {
    return {
      status: 400,
      body: { error: 'Missing required "file" field in form-data.' },
    };
  }

  if (!isCsvFile(uploaded)) {
    return {
      status: 415,
      body: { error: "Unsupported file type. Please upload a .csv file." },
    };
  }

  if (uploaded.size === 0) {
    return {
      status: 400,
      body: { error: "Uploaded CSV file is empty." },
    };
  }

  if (uploaded.size > MAX_CSV_BYTES) {
    return {
      status: 413,
      body: {
        error: `CSV file exceeds the maximum allowed size of ${MAX_CSV_BYTES} bytes.`,
      },
    };
  }

  const csvText = await uploaded.text();

  try {
    const result = await deps.runImportJob({
      userId: auth.userId,
      fileName: uploaded.name || "upload.csv",
      fileSizeBytes: uploaded.size,
      csvText,
    });

    if (result.status === "failed" && result.summary === null) {
      return {
        status: 422,
        body: {
          jobId: result.jobId,
          status: result.status,
          error: result.errorMessage ?? "Invalid CSV format.",
          summary: null,
        },
      };
    }

    return {
      status: 200,
      body: {
        jobId: result.jobId,
        status: result.status,
        error: result.errorMessage,
        summary: result.summary,
      },
    };
  } catch {
    return {
      status: 500,
      body: { error: "Failed to process CSV startup import." },
    };
  }
}
