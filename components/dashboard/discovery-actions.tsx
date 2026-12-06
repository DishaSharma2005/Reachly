"use client";

import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface CsvImportResponse {
  jobId?: string;
  status?: string;
  error?: string | null;
  summary?: {
    total_rows: number;
    processed: number;
    inserted: number;
    updated: number;
    skipped: number;
    failed: number;
    errors: Array<{
      row: number;
      name: string | null;
      errors: Array<{ field: string; message: string }>;
    }>;
  } | null;
}

interface ConnectorRunResponse {
  status?: string;
  connectorId?: string;
  sourceName?: string;
  totalFetched?: number;
  validRecords?: number;
  inserted?: number;
  updated?: number;
  skipped?: number;
  failed?: number;
  discoveryJobId?: string;
  error?: string;
}

export function DiscoveryActions() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvMessage, setCsvMessage] = useState<{
    type: "success" | "error";
    text: string;
    details?: string[];
  } | null>(null);

  const [connectorId, setConnectorId] = useState<
    "web_search" | "yc_oss" | "wikidata" | "github"
  >("yc_oss");
  const [searchQuery, setSearchQuery] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("India");
  const [limit, setLimit] = useState(10);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleCsvUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setCsvMessage({
        type: "error",
        text: "Please select a .csv file to upload.",
      });
      return;
    }

    setCsvLoading(true);
    setCsvMessage(null);

    try {
      const formData = new FormData();
      formData.set("file", selectedFile);

      const response = await fetch("/api/discovery/import-csv", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as CsvImportResponse;

      if (!response.ok) {
        setCsvMessage({
          type: "error",
          text: data.error ?? `CSV import failed (HTTP ${response.status}).`,
        });
        return;
      }

      const s = data.summary;
      if (s) {
        const errorDetails = s.errors
          .slice(0, 5)
          .map(
            (rowErr) =>
              `Row ${rowErr.row}: ${rowErr.errors
                .map((item) => `${item.field}: ${item.message}`)
                .join("; ")}`
          );

        setCsvMessage({
          type: s.failed > 0 && s.processed === 0 ? "error" : "success",
          text: `Processed ${s.processed}/${s.total_rows} rows — ${s.inserted} inserted, ${s.updated} updated, ${s.skipped} skipped, ${s.failed} failed.`,
          details: errorDetails.length > 0 ? errorDetails : undefined,
        });
      } else {
        setCsvMessage({
          type: "success",
          text: "CSV import completed.",
        });
      }

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      router.refresh();
    } catch {
      setCsvMessage({
        type: "error",
        text: "Network error while uploading CSV.",
      });
    } finally {
      setCsvLoading(false);
    }
  }

  async function handleRunConnector(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDiscoveryLoading(true);
    setDiscoveryMessage(null);

    try {
      const response = await fetch("/api/discovery/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectorId,
          query: searchQuery.trim() || undefined,
          location: location.trim() || undefined,
          industry: industry.trim() || undefined,
          limit,
          page: 1,
        }),
      });

      const data = (await response.json()) as ConnectorRunResponse;

      if (!response.ok) {
        setDiscoveryMessage({
          type: "error",
          text:
            data.error ?? `Discovery run failed (HTTP ${response.status}).`,
        });
        return;
      }

      setDiscoveryMessage({
        type: "success",
        text: `${data.sourceName ?? connectorId} completed: fetched ${data.totalFetched ?? 0} — ${data.inserted ?? 0} inserted, ${data.updated ?? 0} updated, ${data.skipped ?? 0} skipped, ${data.failed ?? 0} failed.`,
      });
      router.refresh();
    } catch {
      setDiscoveryMessage({
        type: "error",
        text: "Network error while running discovery.",
      });
    } finally {
      setDiscoveryLoading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* CSV Upload Action */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Import Curated CSV
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload a UTF-8 CSV file with{" "}
              <code className="font-mono text-xs">name</code> and{" "}
              <code className="font-mono text-xs">source_url</code> columns.
            </p>
          </div>
          <Upload className="size-5 shrink-0 text-muted-foreground" />
        </div>

        <form onSubmit={handleCsvUpload} className="mt-4 space-y-4">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0] ?? null);
                setCsvMessage(null);
              }}
              className="block w-full cursor-pointer rounded-lg border border-input bg-background px-3 py-2 text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80"
            />
          </div>

          <Button
            type="submit"
            disabled={csvLoading || !selectedFile}
            className="gap-1.5"
          >
            {csvLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Importing CSV...</span>
              </>
            ) : (
              <>
                <Upload className="size-4" />
                <span>Upload &amp; Import CSV</span>
              </>
            )}
          </Button>
        </form>

        {csvMessage && (
          <div
            role="status"
            className={`mt-4 rounded-lg border px-3 py-2.5 text-sm ${
              csvMessage.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            <div className="flex items-start gap-2">
              {csvMessage.type === "success" ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
              )}
              <div className="space-y-1">
                <p>{csvMessage.text}</p>
                {csvMessage.details && (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs">
                    {csvMessage.details.map((detail, idx) => (
                      <li key={idx}>{detail}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Web & Public Discovery Action */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Autonomous Web &amp; Public Discovery
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Search the live web or public directories with zero API keys,
              automatic deduplication, and provenance logging.
            </p>
          </div>
          <Globe className="size-5 shrink-0 text-muted-foreground" />
        </div>

        <form onSubmit={handleRunConnector} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="connector-source"
                className="block text-xs font-medium text-muted-foreground"
              >
                Discovery source
              </label>
              <select
                id="connector-source"
                value={connectorId}
                onChange={(e) =>
                  setConnectorId(
                    e.target.value as
                      | "web_search"
                      | "yc_oss"
                      | "wikidata"
                      | "github"
                  )
                }
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="web_search">Web Search (HN Show HN)</option>
                <option value="yc_oss">YC Open Source Directory</option>
                <option value="wikidata">Wikidata Query Service</option>
                <option value="github">GitHub Public Repositories</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="discovery-query"
                className="block text-xs font-medium text-muted-foreground"
              >
                Search topic / query (optional)
              </label>
              <input
                id="discovery-query"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. AI Agents, Climate Tech"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="discovery-industry"
                className="block text-xs font-medium text-muted-foreground"
              >
                Industry filter (optional)
              </label>
              <input
                id="discovery-industry"
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g. Fintech, B2B"
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="discovery-location"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Location
                </label>
                <input
                  id="discovery-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="India"
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="discovery-limit"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Limit (1–50)
                </label>
                <input
                  id="discovery-limit"
                  type="number"
                  min={1}
                  max={50}
                  value={limit}
                  onChange={(e) =>
                    setLimit(
                      Math.min(50, Math.max(1, Number(e.target.value) || 10))
                    )
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
            </div>
          </div>

          <Button
            type="submit"
            disabled={discoveryLoading}
            className="gap-1.5"
          >
            {discoveryLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Searching &amp; Importing...</span>
              </>
            ) : (
              <>
                <Globe className="size-4" />
                <span>Run Auto-Discovery</span>
              </>
            )}
          </Button>
        </form>

        {discoveryMessage && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
              discoveryMessage.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {discoveryMessage.type === "success" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{discoveryMessage.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
