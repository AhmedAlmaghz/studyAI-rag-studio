# Review & Remediation Feature

> **Feature ID:** `review` • **Default state:** `enabled` • **Depends on:** `ingestion`

## المسؤولية (Responsibility)

The review feature is the **post-ingestion workflow**: it lets a reviewer
inspect the generated content tree, manually fix problems, and approve
the book for publication. It also owns the remediation engine that
turns raw validation findings into actionable items with safe
auto-fixes.

The book detail page (`/books/[id]`) is the single page where this
feature lives; the books list page (`/books`) is a thin aggregator
that uses the same data layer.

## الواجهات العامة (Public Interfaces)

| Token / Export | Purpose |
|---|---|
| `IReviewService` | High-level orchestration: `getBookDetail`, `publish`, `updateNode`, `applyRemediation`. |
| `IRemediationService` | Diagnostic engine: `diagnose(findings, nodes, chunks) → RemediationItem[]`. |
| `ReviewService` | Concrete `IReviewService`. |
| `RemediationService` | Concrete `IRemediationService`. |
| `ReviewRepository` | Thin data layer over the storage backend. |
| `ReviewManifest` | DI / feature-flag registration. |
| `BOOK_DETAIL`, `PUBLISH_RESULT`, `REMEDIATION_ITEM`, `AUTO_FIX_KIND` | Public types. |

## بنية المجلد (Module Layout)

```
features/review/
├── core/
│   ├── review.interface.ts        # IReviewService
│   ├── remediation.interface.ts   # IRemediationService
│   └── types.ts                   # BookDetail, RemediationItem, …
├── data/
│   └── review.repository.ts       # Storage wrapper
├── domain/
│   ├── review.service.ts          # publish / updateNode / applyRemediation
│   ├── remediation.service.ts     # diagnostic engine
│   └── remediation.legacy-bridge.ts # re-exports `diagnoseFindings` for the legacy `@/lib/remediation` shim
├── api/
│   └── books/
│       ├── [id]/route.ts          # GET /api/books/[id]
│       ├── [id]/publish/route.ts  # POST /api/books/[id]/publish
│       ├── [id]/node/route.ts     # POST /api/books/[id]/node
│       └── [id]/remediate/route.ts # POST /api/books/[id]/remediate
├── ui/
│   ├── books-list-page.tsx        # /books
│   ├── delete-book-button.tsx     # books list action
│   ├── book-detail-page.tsx       # /books/[id]
│   ├── review-tree.tsx            # hierarchical content tree
│   ├── publish-controls.tsx       # publish gate
│   └── remediation-panel.tsx      # remediation items + auto-fix approval
├── manifest.ts                    # DI + feature-flag registration
└── README.md                      # this file
```

## التبعيات (Dependencies)

| Depended on | Why |
|---|---|
| `@/shared/storage` | Read book, nodes, chunks, stages, versions, audit. |
| `@/shared/util` | `nowIso` for publish timestamps. |
| `@/lib/pipeline` (legacy) | `runValidation` re-runs the structural gate before publish. |
| `@/lib/service` (legacy) | The legacy `publishBook` / `applyRemediation` functions delegate here. |
| `@/core/di/tokens` | DI tokens. |
| `@/core/feature-flags/types` | `FeatureManifest` shape. |

The feature depends **only on the ingestion feature's manifest**, and
read/write access to the storage backend. It does NOT depend on
curriculum, question-bank, search, or QA — those are independent.

## بوابة النشر (Publish Gate)

The `ReviewService.publish()` method is the single source of truth for
"can this book go live?". It enforces, in order:

1. The book exists.
2. There are no `error`-level findings on the book.
3. Every chunk has a stored embedding (no missing vectors).
4. Re-running `runValidation` on the (possibly mutated) stored data
   produces no errors.
5. The version row is flipped to active and an audit entry is
   appended.

If any of these fail, the function returns `{ ok: false, reason: "…" }`
with an Arabic reason; the UI surfaces the reason in a banner and keeps
the publish button disabled.

## محرك الإصلاح (Remediation Engine)

The diagnostic engine (`RemediationService.diagnose`) takes the
validation findings, the content nodes, and the lite chunks, and
produces a list of `RemediationItem`. Each item has:

* `key` — a stable identifier so the UI can key the list.
* `code` — the finding code (`DUPLICATE_HASH`, `ORPHAN_NODE`, etc.).
* `level` — `error` or `warning`.
* `title`, `diagnosis`, `instructions` — Arabic strings for the UI.
* `location` — node title + path + line range + content preview.
* `autoFix` — `null` (manual-only) or `{ kind, label, consequence, payload }`.

The supported auto-fix kinds are:

* **`dedupe_chunks`** — keep one of N identical-by-contentHash chunks,
  delete the rest. Safe because the content is byte-identical.
* **`relink_orphan`** — set `parentId = null` so an orphan node becomes
  a root-level node of the book. Reviewer can then re-link manually.
* **`accept`** — mark a `warning`-level finding as accepted (it stays
  visible in the panel but does not block the publish gate).

The client **always** shows the `consequence` string and requires an
explicit confirmation before calling `POST /api/books/[id]/remediate`.
The server **re-validates** after applying the fix and updates the
book status; if errors remain the `remainingErrors` field tells the UI
to keep the publish button disabled.

## استخدام (Usage)

### From another feature (via DI)

```ts
import { resolve } from "@/core/di/bootstrap";
import { TOKENS } from "@/core/di/tokens";
import type { IReviewService } from "@/features/review/core/review.interface";

const review = resolve<IReviewService>(TOKENS.IReviewService);
const detail = await review.getBookDetail(bookId);
```

### From a route handler (direct instantiation)

```ts
import { ReviewService } from "@/features/review/domain/review.service";
const service = new ReviewService();
const res = await service.applyRemediation(bookId, { kind, payload });
```

This is the pattern used by the four API route handlers in
`features/review/api/books/[id]/`.

## الميزة (Feature Flag)

The feature is **enabled by default** and depends on the `ingestion`
feature being enabled (it reads what ingestion has written). To take
it offline for maintenance:

```ts
reviewManifest.defaultState = "maintenance";
```

## تطوير (Development)

* The 221-line `src/lib/remediation.ts` is now a thin re-export shim.
  All real logic lives in
  [`RemediationService`](./domain/remediation.service.ts) and its
  legacy bridge that preserves the `diagnoseFindings` function name
  for callers that still import from `@/lib/remediation`.
* The `BookDTO["status"]` union lives in `@/shared/util/domain`. The
  `needs_reembedding` status (set by storage-admin's drift detector)
  is what triggers the "إعادة التضمين" hint in `publish-controls.tsx`.
* When adding a new auto-fix kind, add the dispatch branch to
  `ReviewService.applyRemediation`, the `AutoFixKind` union, the
  `diagnoseOne` switch in `RemediationService`, AND the UI button
  in `remediation-panel.tsx` — the four changes are independent
  but each is required.
