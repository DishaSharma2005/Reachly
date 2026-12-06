# Startup Data Sourcing & CSV Import Guide

This document describes how curated Indian startup data is formatted, validated, deduplicated, and imported into Reachly.

---

## 1. Supported CSV Format

- **Encoding**: UTF-8 (UTF-8 BOM is automatically stripped).
- **Delimiters & Quoting**: Standard comma-separated values supporting double-quoted fields, commas inside quoted fields, escaped quotes (`""`), and `LF` or `CRLF` line endings.
- **Limits**:
  - Maximum file size: **2 MB** (`2,097,152` bytes).
  - Maximum data rows per import: **1,000** rows (excluding header).
- **Template**: See [`data/templates/startups-template.csv`](../data/templates/startups-template.csv).

---

## 2. Columns

Header names are normalized (trimmed, lowercased, spaces/hyphens converted to underscores).

| Column | Required | Validation & Normalization |
| --- | --- | --- |
| `name` | **Yes** | Non-empty string; internal whitespace collapsed while preserving readable casing. |
| `website` | No | Must be a valid `http(s)` URL or domain name (e.g. `https://example.in` or `example.in`). Empty cells become `null`. |
| `description` | No | Trimmed; internal whitespace collapsed; empty cells become `null`. |
| `industry` | No | Trimmed; internal whitespace collapsed; empty cells become `null`. |
| `location` | No | Trimmed; internal whitespace collapsed; empty cells become `null`. |
| `funding_stage` | No | Trimmed; internal whitespace collapsed; empty cells become `null`. |
| `source_name` | No | Human-readable source label (e.g. `Official Website`, `YC Directory`). Defaults to `"CSV import"` when omitted. |
| `source_url` | **Yes** (CSV) | Required for CSV imports; must be a valid `http(s)` URL. |

---

## 3. How Validation Works

Each row is validated individually using `startupRecordSchema` (`services/company-extraction/schema.ts`):
- Invalid rows are **not** silently dropped or marked successful; they are recorded in `summary.errors` with their CSV line number, raw `name`, and field-level messages.
- Valid rows in the same file continue to be processed even if other rows fail validation.

---

## 4. How Duplicate Detection & Enrichment Work

Implemented in `services/company-extraction/deduplicate-core.ts` & `deduplicate.ts`:

1. **Primary Match (Normalized Domain)**:
   - `normalizeDomain` strips `http(s)://`, `www.`, paths, trailing slashes, query parameters, and fragments, and lowercases the domain (matching PostgreSQL `public.normalize_domain`).
   - Example: `https://www.Example.IN/about?ref=1` matches `http://example.in`.
2. **Fallback Match (Missing Website)**:
   - When `website` is absent, Reachly matches cautiously on **both** normalized `name` (case-insensitive) and normalized `location` (case-insensitive) so companies with the same name in different cities are not merged.
3. **Selective Enrichment**:
   - If no match exists, a new row is inserted into `startups` (`source_status = 'discovered'`).
   - If a match exists, **only missing/empty fields** (`website`, `description`, `industry`, `location`, `funding_stage`) are filled in; existing non-empty values are never overwritten.
   - Concurrent `23505` unique violations on `startups_normalized_domain_uidx` are caught, reloaded, and handled safely.

---

## 5. How Provenance Is Stored

`services/company-extraction/provenance.ts` logs provenance to `data_sources`:
- `entity_type`: `'startup'`
- `entity_id`: startup UUID
- `source_name`: normalized source name (or derived domain if only `source_url` was given)
- `source_url`: validated source URL (`null` if omitted)
- `collected_at`: UTC timestamp of the import

Before inserting, Reachly checks whether an identical `(entity_type, entity_id, source_name, source_url)` row already exists so repeated imports do not create duplicate provenance entries, while preserving multiple distinct sources for the same startup.

---

## 6. How to Run an Import

Send an authenticated `POST` request with `multipart/form-data` containing a `file` field to `/api/discovery/import-csv`:

```bash
curl -X POST http://localhost:3000/api/discovery/import-csv \
  -H "Cookie: <your-supabase-session-cookies>" \
  -F "file=@data/curated/indian-startups.csv"
```

- Requires an active authenticated Supabase session (`auth.getUser()`).
- Creates and updates a `discovery_jobs` record (`job_type = 'csv_import'`) for the authenticated user (`pending` → `running` → `completed` or `failed`).

---

## 7. Interpreting the Import Summary

The API returns JSON with `{ jobId, status, error, summary }`:

- `total_rows`: Total non-blank data rows parsed from the CSV.
- `processed`: Valid rows persisted (`inserted + updated + skipped`).
- `inserted`: New startups created.
- `updated`: Existing startups enriched with previously missing fields.
- `skipped`: Existing startups where no new fields needed updating.
- `failed`: Rows that failed validation or persistence.
- `errors`: Array of `{ row, name, errors: [{ field, message }] }` for every failed row.

---

## 8. Public Source Connectors (Phase B)

For automated discovery from permitted public sources (`wikidata`, `yc_oss`, `github`), see [`docs/public-source-connectors.md`](./public-source-connectors.md). All connectors reuse the same `validateCsvStartupRecord`, `normalizeStartupRecord`, `upsertStartupWithClient`, and `recordProvenanceWithClient` pipeline.
