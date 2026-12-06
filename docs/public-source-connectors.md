# Public Startup Source Connectors (Phase B)

Reachly integrates with 4 publicly accessible, keyless/open-access data sources to discover Indian startups while reusing Phase A validation, normalization, deduplication, `data_sources` provenance, and `discovery_jobs` tracking.

---

## 1. Implemented Sources

### 1.0 Live Web Search (`web_search`)
- **Endpoint**: `https://html.duckduckgo.com/html/`
- **Access Method**: HTTP `GET` querying DuckDuckGo HTML search results (no API key required), filtering out social/aggregator domains, and fetching each candidate's homepage metadata (`og:site_name`, `<title>`, `<meta name="description">`).
- **Optional Local LLM**: If a local **Ollama** instance is running (`OLLAMA_BASE_URL`, default `http://127.0.0.1:11434`, `OLLAMA_MODEL`, default `llama3.2`), Reachly uses it to clean structured startup fields; otherwise it falls back seamlessly to deterministic `cheerio` + regex parsing.
- **Authentication**: None required.
- **Rate Limits**: Enforces 15s timeouts, `limit` caps, and surfaces `429`/`403`/bot-challenge responses cleanly without bypassing anti-bot checks.

### 1.1 Wikidata Query Service (`wikidata`)
- **Official Website & Docs**: https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service
- **API Endpoint**: `https://query.wikidata.org/sparql`
- **Access Method**: HTTP `GET` with `Accept: application/sparql-results+json` and a descriptive `User-Agent` header.
- **Authentication**: None required. Optional `WIKIDATA_USER_AGENT` env var to customize contact info.
- **Terms & License**: CC0 1.0 Public Domain.
- **Rate Limits**: Max 5 concurrent queries per IP, 60s query timeout; respects `Retry-After` on HTTP `429`.
- **Field Mapping**:
  - `itemLabel` → `name`
  - `website` (`wdt:P856`) → `website`
  - `itemDescription` → `description`
  - `industryLabel` (`wdt:P452`) → `industry`
  - `hqLabel` (`wdt:P159`) → `location`
  - `funding_stage` → `null` (not assumed)
  - `source_name` → `"Wikidata Query Service"`
  - `source_url` → Wikidata entity URI (`item.value`)
- **Limitations**: Uses direct `wdt:P31` membership on startup/enterprise/business classes (`Q129238`, `Q6881511`, `Q4830453`) with Indian headquarters (`wdt:P159 / wdt:P17 wd:Q668`) and a `LIMIT` subquery to stay within the 15s timeout; as a result, it returns both startups and larger established Indian enterprises, and `funding_stage` is `null`. Filtered queries (`query`, `industry`, `location`) may still run slower on WDQS depending on selectivity.

### 1.2 YC Open Source Directory (`yc_oss`)
- **Official Website & Docs**: https://github.com/yc-oss/api
- **API Endpoint**: `https://yc-oss.github.io/api/companies/all.json`
- **Access Method**: HTTP `GET` fetching the MIT-licensed community JSON mirror of Y Combinator's public company directory, filtered in-memory for India (`regions` or `all_locations` matching `"India"`).
- **Authentication**: None required.
- **Terms & License**: MIT-licensed open-source project (`yc-oss/api`) mirroring Y Combinator's public Algolia index. *(Note: this is a community mirror rather than a first-party YC API.)*
- **Rate Limits**: Static JSON hosted on GitHub Pages; avoid excessive polling.
- **Field Mapping**:
  - `name` → `name`
  - `website` → `website`
  - `one_liner || long_description` → `description`
  - `industry || subindustry` → `industry`
  - `all_locations` → `location`
  - `stage` → `funding_stage` (or `null`)
  - `source_name` → `"YC Open Source Directory"`
  - `source_url` → `url` (YC company page URL)
- **Limitations**: Only covers Y Combinator-backed Indian startups; `all.json` downloads the full directory before slicing pages.

### 1.3 GitHub Public Repositories (`github`)
- **Official Website & Docs**: https://docs.github.com/en/rest/search/search
- **API Endpoint**: `https://api.github.com/search/repositories`
- **Access Method**: HTTP `GET` querying `topic:india is:public fork:false archived:false -topic:awesome-list -topic:awesome -awesome` (plus optional `query`/`industry`/`location`), sorted by stars. Only repositories owned by a GitHub `Organization` with a valid `homepage` URL are accepted; personal repositories and repos without a valid homepage are placed in `rejectedRecords`.
- **Authentication**: Optional `GITHUB_TOKEN` (increases search limit from 10 req/min unauthenticated to 30 req/min authenticated).
- **Rate Limits**: 10 req/min unauthenticated / 30 req/min authenticated; max 1,000 results per search query. Handles HTTP `429` and HTTP `403` (`x-ratelimit-remaining: 0`) with `Retry-After` / `x-ratelimit-reset`.
- **Field Mapping**:
  - `owner.login` (when `owner.type === "Organization"`) or `name` → `name`
  - `homepage` (if valid `http(s)` URL/domain) → `website`
  - `description` → `description`
  - First non-`india` topic in `topics` → `industry`
  - `location` → `null` (not reliably returned by repository search)
  - `funding_stage` → `null`
  - `source_name` → `"GitHub Public Repositories"`
  - `source_url` → `html_url`
- **Limitations**: Even with `Organization` + `homepage` filtering, GitHub repository search surfaces open-source organizations and community directories rather than a dedicated startup registry (not every GitHub organization is a startup), and `location`/`funding_stage` are `null`.

---

## 2. Connector Architecture, Deduplication & Provenance

- **Connector Interface** (`services/connectors/types.ts`): `StartupConnector` (`id`, `sourceName`, `officialUrl`, `rateLimitNote`, `fetchStartups(params, options)`).
- **HTTP Guardrails** (`services/connectors/http.ts`): `fetchJsonWithTimeout` enforces 15s timeouts via `AbortController`, handles `429`/`403` rate limits, `4xx`/`5xx`, `INVALID_JSON`, and `NETWORK_ERROR` without aggressive retries.
- **Registry Allowlist** (`services/connectors/registry.ts`): Only `"web_search"`, `"wikidata"`, `"yc_oss"`, and `"github"` are permitted; clients cannot supply arbitrary URLs.
- **Pipeline Integration** (`services/discovery/connector-runner-core.ts` & `connector-runner.ts`):
  1. Validates candidates with `validateCsvStartupRecord` (requiring `name` and valid `http(s)` `source_url`).
  2. Normalizes with `normalizeStartupRecord`.
  3. Deduplicates and selectively enriches missing fields via `upsertStartupWithClient` (handling `23505`).
  4. Records provenance in `data_sources` via `recordProvenanceWithClient`.
  5. Tracks `discovery_jobs` (`pending` → `running` → `completed` / `failed`).

---

## 3. Running & Testing Connectors

### API Usage (`POST /api/discovery/run`)
Requires an authenticated Supabase session cookie.

```bash
curl -X POST http://localhost:3000/api/discovery/run \
  -H "Content-Type: application/json" \
  -H "Cookie: <your-supabase-auth-cookies>" \
  -d '{
    "connectorId": "yc_oss",
    "industry": "Fintech",
    "limit": 10,
    "page": 1
  }'
```

### Unit Tests (Mocked Network & Mocked DB)
```bash
node --test services/connectors/connectors.test.ts services/discovery/connector-runner.test.ts app/api/discovery/run/route.test.ts
```

### Manual Smoke Test Against Live Sources
1. Apply both SQL migrations in `supabase/migrations/` and configure `.env.local`.
2. Start `npm run dev` and sign in via Supabase Auth.
3. Send a `POST /api/discovery/run` request with `{ "connectorId": "yc_oss", "limit": 5, "page": 1 }` (start with small `limit` values).
4. Inspect the JSON response and verify rows in `startups`, `data_sources`, and `discovery_jobs`.

---

## 4. Adding Another Connector

1. Create `services/connectors/<new-source>.ts` implementing `StartupConnector` and using `fetchJsonWithTimeout` + `validateCsvStartupRecord`.
2. Add the new ID to `CONNECTOR_IDS` in `services/connectors/types.ts` and register it in `services/connectors/registry.ts`.
3. Add mocked unit tests in `services/connectors/` and document its terms, rate limits, and field mapping here.
