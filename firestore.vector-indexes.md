# Firestore Vector Search Index (Phase 4)

The Firestore repository in this project uses **Firestore Vector Search** with
the `findNearest` API for native semantic search. The index is **not**
declared in [`firestore.indexes.json`](./firestore.indexes.json) because
Firestore Vector Search indexes are managed via `gcloud` (or the Firebase
Console), not via the `firebase deploy --only firestore:indexes` JSON file.

## Required configuration

| Setting                | Value              | Source of truth                           |
|------------------------|--------------------|-------------------------------------------|
| `collectionGroup`      | `retrievalChunks`  | [`src/config/embedding.config.ts`](./src/config/embedding.config.ts) → `VECTOR_INDEX_CONFIG.collectionGroup` |
| `field`                | `embedding`        | `VECTOR_INDEX_CONFIG.field`               |
| `dimension`            | `1536`             | `EMBEDDING_DIMENSIONS` (single source of truth) |
| `distanceMeasure`      | `COSINE`           | `VECTOR_INDEX_CONFIG.distanceMeasure`     |

## Create the index

Run the gcloud command once per project. The `--field-config` flag is the
canonical declaration; the Firestore Admin SDK will not use `findNearest`
natively until this completes (initial build can take a few minutes for
large corpora).

```bash
gcloud firestore indexes composite create \
  --collection-group=retrievalChunks \
  --query-scope=VECTOR \
  --field-config=field-path=embedding,type=vector,dimension=1536,distance-measure=COSINE
```

## Verify

```bash
gcloud firestore indexes composite list --filter="queryScope=VECTOR"
```

You should see a row with `collectionGroup=retrievalChunks` and the field
config above. Until that returns, `FirestoreRepository.semanticSearch()`
catches the `findNearest` error and falls back to
`semanticSearchInMemoryWithStats` (visible via the `verbose=true` mode of
`/api/search` — the `stats.backend` field will be `"in_memory"`).

## Health check

The `/api/health` route reports a `firestore.vectorIndexLikelyExists`
boolean derived from `VECTOR_INDEX_CONFIG` (dimension + distance measure).
It cannot introspect the real Firestore index state without admin SDK
tricks, so the value is a *configuration* check rather than a runtime
probe. Use the `gcloud` command above to confirm the actual index.

## Why a sidecar file instead of `firestore.indexes.json`?

The `firebase deploy --only firestore:indexes` command validates the JSON
against the Firestore REST schema. Vector index entries are not part of
that schema as of the current Firebase CLI; the supported path is the
gcloud command above (or the Console UI). Keeping the gcloud command in
this sidecar file means `firebase deploy` continues to work, while the
vector index steps are version-controlled with the rest of the code.
