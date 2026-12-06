# Curated Indian Startup Dataset — Sourcing Checklist (100–150 Startups)

> **Status**: **Pending real data collection.** `data/curated/indian-startups.csv` currently contains only the column headers. No fabricated or placeholder startup records have been added.

## Sourcing Rules

1. **Zero Fabrication**: Every row must represent a real, active Indian startup verified against its official website or a permitted public source.
2. **Verifiable Provenance**: Every row must include `source_name` and a working `source_url` (e.g., the official company website, Startup India / DPIIT public listing, Y Combinator public directory, or official press release).
3. **Compliance**: Respect site Terms of Service, `robots.txt`, and access controls. Do not include guessed or unverified founder email addresses.
4. **Target Volume**: 100–150 startups across diverse Indian hubs (Bengaluru, Mumbai, Delhi NCR, Hyderabad, Pune, Chennai) and stages (Pre-Seed, Seed, Series A, Series B+).

## Collection Checklist

- [ ] **Batch 1 (25–40)**: SaaS, Developer Tools & AI startups (verify official website + `source_url`)
- [ ] **Batch 2 (25–40)**: FinTech & B2B Commerce startups (verify official website + `source_url`)
- [ ] **Batch 3 (25–40)**: HealthTech, ClimateTech & DeepTech startups (verify official website + `source_url`)
- [ ] **Batch 4 (25–30)**: Consumer, EdTech & Logistics startups (verify official website + `source_url`)
- [ ] **Validation Dry-Run**: Verify CSV formatting against `data/templates/startups-template.csv`
- [ ] **Import & Audit**: Upload via `POST /api/discovery/import-csv` and confirm `failed === 0` and `discovery_jobs.status === 'completed'`
