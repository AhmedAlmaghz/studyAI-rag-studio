# Storage Admin

> Operator-only endpoints that keep the storage layer healthy: drift
> scan, on-demand re-embed, retention cleanup, and FTS schema
> migration. None of these have a UI — they're triggered by scheduled
> jobs (cron / Cloud Task) or by an admin button in the dashboard.

## Folder layout

```
src/features/storage-admin/
├── core/
│   ├── types.ts                   # DriftScanResult, ReembedResult, …
│   └── storage-admin.interface.ts # IStorageAdminService contract
├── domain/
│   └── storage-admin.service.ts   # StorageAdminService
├── api/
│   ├── drift.route.ts             # GET/POST /api/jobs/drift
│   ├── reembed.route.ts           # POST  /api/jobs/reembed
│   ├── retention.route.ts         # POST  /api/jobs/retention
│   └── schema-migration.route.ts  # GET/POST /api/schema-migration
├── manifest.ts                    # FeatureManifest + DI registration
└── README.md
```

## Endpoints

### `GET | POST /api/jobs/drift` — silent-drift scan (Section 8.D)
Scans every retrieval chunk for a missing or version-mismatched
embedding. Returns the list of `DriftRow`s for re-embedding queueing.
Both verbs are supported so a Cloud Task can ping either method.

### `POST /api/jobs/reembed` — on-demand re-embed (Section 8.C)
Re-embeds **only** the chunks flagged `needsReEmbedding=true` (set by
the review service when a node is manually edited). Designed to run
OUTSIDE an HTTP request lifecycle for large jobs.

```http
POST /api/jobs/reembed
{ "bookId": "abc-123" }
```

### `POST /api/jobs/retention` — 30-day cleanup (Section 6)
Purges nodes and chunks of **INACTIVE** versions older than the
retention window, so old content is removed only after students have
had time to update their local app build.

```http
POST /api/jobs/retention
{ "retentionDays": 30 }   // optional; default 30
```

### `GET | POST /api/schema-migration` — schema migration
- `GET` returns the embedding schema-migration re-embedding plan.
- `POST` runs the Phase 2 FTS infrastructure migration (idempotent):
  adds the `search_text` columns, backfills them, and creates the
  FTS5 virtual tables (SQLite) or GIN expression indexes (Postgres).
  Safe to call repeatedly; each step reports `ok | skipped | error`.

## Backwards compatibility

The original `src/app/api/jobs/*` and `src/app/api/schema-migration`
files are now thin re-export shims that delegate to the feature's
`api/*.route.ts` handlers. The legacy `lib/reembedding.ts` and
`lib/fts-migration.ts` modules are kept as the actual implementations
(they are the canonical store for the SQL/Postgres migrations and
should be the only place that imports `drizzle-orm` directly).

## Dependency

The service depends on the `ingestion` feature (for the version-aware
write path used by retention) and on `review` (for the
`needsReEmbedding` flag surfaced by drift scan). Manifest ordering:

```
ingestion → qa → review → auth → storage
```
