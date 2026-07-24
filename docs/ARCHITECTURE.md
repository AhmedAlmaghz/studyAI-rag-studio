# Curriculum Processing RAG Studio — Architecture Design

> Modular Monolith, Feature-Based Architecture for the Ingestion Studio.
> Built on Next.js 16 (App Router), TypeScript, Drizzle ORM, Firebase Admin, Gemini AI.

---

## Table of Contents

1. [Overview of the New Architecture](#1-overview-of-the-new-architecture)
2. [Proposed Folder Structure](#2-proposed-folder-structure)
3. [Detailed Domain Design (9 Features)](#3-detailed-domain-design-9-features)
4. [Feature Flags System](#4-feature-flags-system)
5. [Dependency Injection Container](#5-dependency-injection-container)
6. [Migration Plan](#6-migration-plan)
7. [Architecture Rules & Conventions](#7-architecture-rules--conventions)
8. [Inter-Domain Dependency Graph](#8-inter-domain-dependency-graph)

---

## 1. Overview of the New Architecture

### 1.1 Modular Monolith — Feature-Based

The current codebase is a **horizontal layered monolith**: all logic lives under `src/lib/` (services), `src/db/` (data), and `src/app/` (UI). This works for a small app but breaks down as features grow because:

- Every file in `src/lib/` can import every other file → **implicit coupling**.
- Adding/removing a feature requires touching scattered files across `lib/`, `db/`, `app/`.
- No clear ownership boundaries → merge conflicts and unclear responsibility.

The proposed architecture is a **Modular Monolith organized by Feature** (Vertical Slices):

- The application is a **single deployable unit** (one Next.js app) — no microservices.
- Internally it is partitioned into **independent feature modules**, each owning its own Core, Data, Domain, and UI layers.
- Features communicate **only through explicitly declared interfaces** — never through direct imports of another feature's internals.
- A thin `app/` router delegates to feature UI entry points; it contains no business logic.

This gives us the **isolation and replaceability of microservices** with the **operational simplicity of a monolith**.

### 1.2 The Four Layers

Every feature is internally structured into four layers. Dependencies flow **downward only**:

```mermaid
flowchart TD
    UI["UI Layer<br/>React components, App Router pages"]
    Domain["Domain Layer<br/>Business logic, services, orchestration"]
    Data["Data Layer<br/>Repositories, Drizzle schema, DTOs"]
    Core["Core Layer<br/>Types, errors, config, interfaces"]

    UI --> Domain
    Domain --> Data
    Domain --> Core
    Data --> Core
    UI --> Core
```

| Layer | Responsibility | May Import |
|-------|---------------|------------|
| **Core** | Pure types, interfaces, errors, config tokens, feature-flag declarations. No runtime logic that touches I/O. | `src/core/*`, `src/shared/*` (types only) |
| **Data** | Repository implementations, Drizzle table definitions, DTO mappers, storage adapters. | `src/core/*`, `src/shared/db`, `src/shared/storage` |
| **Domain** | Use-cases, orchestration, business rules, validation. The "brain" of the feature. | `src/core/*`, own `data/`, `src/shared/*` (AI, storage interfaces), other features' **published interfaces only** |
| **UI** | React server/client components, App Router pages, API route handlers. Thin — delegates to Domain. | `src/core/*`, own `domain/`, `src/shared/ui` |

### 1.3 Feature Flag Principle

Every feature is **registered** in a central `FeatureFlagRegistry`. A feature can be in one of three states:

- **`enabled`** — fully active; routes, UI, and services are wired.
- **`disabled`** — routes return 404 / "feature unavailable"; UI panels render a disabled placeholder; services are not resolved by the DI container.
- **`maintenance`** — read-only mode; existing data is visible but mutations are blocked (useful during migrations).

Flags are resolved from **environment variables** (static, build-time) and **runtime settings** (DB-backed, hot-reloadable via the Settings feature). The middleware and App Router consult the registry before mounting any feature surface.

---

## 2. Proposed Folder Structure

```
src/
  core/                        # Cross-cutting primitives — no feature logic
    types/                     # Shared domain primitives (IDs, Result<T>, etc.)
      result.ts                # Result<T, E> / ok / err
      ids.ts                   # Branded id types (BookId, NodeId, ChunkId...)
    errors/
      base-error.ts            # AppError hierarchy
      feature-disabled.ts      # FeatureDisabledError
    logger/
      logger.ts                # Structured logger interface + console impl
    config/
      env.ts                   # Typed process.env loader (zod-validated)
      embedding.config.ts      # ← migrated from src/config/
    feature-flags/
      registry.ts              # FeatureFlagRegistry singleton
      types.ts                 # FeatureId, FeatureState, FeatureManifest
    di/
      container.ts             # DI container
      tokens.ts                # Injection tokens (Symbol-based)
      lifecycle.ts             # Singleton / Transient / RequestScoped

  shared/                      # Shared infrastructure adapters — usable by all features
    db/
      index.ts                 # Drizzle client factory (← src/db/index.ts)
      dialect.ts               # ← src/db/dialect.ts
      schema.ts                # ← src/db/schema.ts (re-exports active dialect)
      schema.pg.ts
      schema.sqlite.ts
    storage/
      types.ts                 # StorageRepository interface (← src/lib/storage/types.ts)
      firestore.ts             # FirestoreRepository
      postgres.ts              # PostgresRepository
      index.ts                 # getRepository() factory
    ai/
      ai.ts                    # Gemini client (← src/lib/ai.ts)
      ai-config.ts             # ← src/lib/ai-config.ts
      gemini-probe.ts          # ← src/lib/gemini-probe.ts
    auth/
      auth.ts                  # Session helpers (← src/lib/auth.ts)
    ui/
      ui.tsx                   # Shared UI primitives (← src/components/ui.tsx)
      arabic-text.ts           # ← src/lib/arabic-text.ts (text utils used by UI + search)
    util/
      util.ts                  # uuid, nowIso, estimateTokens (← src/lib/util.ts)
      markdown.ts              # ← src/lib/markdown.ts (generic parser)
      chunking.ts              # ← src/lib/chunking.ts (generic chunker)
      ranking.ts               # ← src/lib/ranking.ts (RRF — shared by search + qa)

  features/                    # Independent feature modules
    ingestion/
      core/
        types.ts               # BookMeta, SourceFile, PipelineResult, StageResult
        errors.ts
        pipeline.interface.ts  # IPipelineService
      data/
        ingestion.repository.ts
      domain/
        pipeline.service.ts    # ← src/lib/pipeline.ts logic
        stages/
          parse.stage.ts
          enrich.stage.ts
          build.stage.ts
          embed.stage.ts
          validate.stage.ts
      ui/
        upload-page.tsx        # ← src/app/upload/page.tsx
        load-sample-button.tsx
      api/
        upload.route.ts        # ← src/app/api/upload/route.ts
        books/                 # book CRUD + node routes
      README.md
      manifest.ts              # Feature manifest (id, flag, routes, di registrations)

    storage/                   # NOTE: storage is a *shared infra*, but backend
      core/                    # selection + drift/reembedding jobs are a feature
        types.ts
        backend.interface.ts
      data/
        runtime.ts             # ← src/lib/storage-runtime.ts
      domain/
        backend.service.ts     # active backend selection
        drift.service.ts       # ← src/app/api/jobs/drift
        reembedding.service.ts # ← src/lib/reembedding.ts
        retention.service.ts
      ui/
        (none — admin-only jobs)
      api/
        jobs/
          drift.route.ts
          reembed.route.ts
          retention.route.ts
        schema-migration.route.ts
      README.md
      manifest.ts

    search/
      core/
        types.ts               # SearchMode, SearchParams, SearchHit
        search.interface.ts    # ISearchService
      data/
        search.repository.ts   # FTS + vector queries
      domain/
        search.service.ts      # ← src/lib/search.ts
        ranking.ts             # weightedRRF (or import shared/util/ranking)
      ui/
        search-page.tsx        # ← src/app/search/page.tsx
        components/
          chunk-result-card.tsx
          node-result-card.tsx
          filter-chips.tsx
          mode-toggle.tsx
          stats-panel.tsx
          results-list.tsx
          loading-skeleton.tsx
          empty-states.tsx
      api/
        search.route.ts        # ← src/app/api/search/route.ts
      README.md
      manifest.ts

    review/
      core/
        types.ts               # RemediationItem, AutoFixKind
        review.interface.ts    # IReviewService, IRemediationService
      data/
        review.repository.ts   # audit logs, node updates
      domain/
        remediation.service.ts # ← src/lib/remediation.ts
        review.service.ts      # tree view, publish flow
      ui/
        review-tree.tsx        # ← src/app/books/[id]/ReviewTree.tsx
        remediation-panel.tsx  # ← src/app/books/[id]/RemediationPanel.tsx
        publish-controls.tsx   # ← src/app/books/[id]/PublishControls.tsx
        book-detail-page.tsx   # ← src/app/books/[id]/page.tsx
        books-list-page.tsx    # ← src/app/books/page.tsx
        delete-book-button.tsx
      api/
        books/
          [id]/
            route.ts
            node.route.ts
            publish.route.ts
            remediate.route.ts
          exists.route.ts
      README.md
      manifest.ts

    qa/
      core/
        types.ts               # ReferenceQuestion, QaMetrics
        qa.interface.ts        # IQaService
      data/
        qa.repository.ts       # reference_questions table
      domain/
        qa.service.ts          # ← src/lib/qa.ts (generate + evaluate)
      ui/
        qa-panel.tsx           # ← src/app/books/[id]/QaPanel.tsx
      api/
        qa/
          [id].route.ts
      README.md
      manifest.ts

    question-bank/
      core/
        types.ts               # QuestionBankJson, QuestionDTO
        question-bank.interface.ts
      data/
        question-bank.repository.ts
      domain/
        question-bank.service.ts # ← src/lib/question-bank.ts
      ui/
        question-bank-page.tsx   # ← src/app/question-bank/page.tsx
      api/
        question-bank/
          route.ts
          upload.route.ts
      README.md
      manifest.ts

    curriculum/
      core/
        types.ts               # CurriculumFrontmatter, CurriculumLesson
        curriculum.interface.ts
      data/
        curriculum.repository.ts
      domain/
        curriculum.service.ts  # ← src/lib/curriculum.ts
      ui/
        curriculum-page.tsx    # ← src/app/curriculum/page.tsx
      api/
        curriculum/
          upload.route.ts
      README.md
      manifest.ts

    settings/
      core/
        types.ts               # AppSettings, BackendChoice
        settings.interface.ts  # ISettingsService
      data/
        settings.repository.ts # app_settings table
      domain/
        settings.service.ts    # ← src/lib/settings.ts
      ui/
        settings-page.tsx      # ← src/app/settings/page.tsx
        settings-form.tsx
      api/
        settings/
          route.ts
          test.route.ts
          test-gemini.route.ts
      README.md
      manifest.ts

    auth/
      core/
        types.ts               # Session, AuthConfig
        auth.interface.ts      # IAuthService
      data/
        (stateless — no table)
      domain/
        auth.service.ts        # ← src/lib/auth.ts (token make/verify)
      ui/
        login-page.tsx         # ← src/app/login/page.tsx
      api/
        (handled by middleware)
      middleware.ts            # ← src/middleware.ts (feature-aware)
      README.md
      manifest.ts

  app/                         # Next.js App Router — THIN shell
    layout.tsx                 # global layout, mounts feature nav
    page.tsx                   # dashboard — aggregates feature status
    globals.css
    (feature routes are re-exported from features/*/ui or features/*/api)
```

### 2.1 Key Principles of the Structure

1. **`src/core/`** has **zero** feature knowledge — only primitives.
2. **`src/shared/`** holds infrastructure adapters (DB, AI, storage, auth, UI kit). Features depend on these via interfaces, never on concrete implementations directly (except through DI).
3. **`src/features/<name>/`** is a **self-contained vertical slice**. Nothing outside `features/<name>/` imports its internals; cross-feature access goes through `features/<name>/core/<name>.interface.ts`.
4. **`src/app/`** is a **thin delegation shell**. Each route file is at most ~10 lines: it imports the feature's UI component or API handler and re-exports it. No business logic lives here.
5. Each feature ships a **`manifest.ts`** that declares: its `FeatureId`, default flag state, DI registrations, and route mount points. The app boots by reading all manifests.

---

## 3. Detailed Domain Design (9 Features)

> Convention: every feature exposes a **public interface** in `core/<feature>.interface.ts`. Other features import **only** that interface, never the concrete service.

### 3.1 Ingestion

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Transform uploaded Markdown curriculum files into validated RAG data: parse → enrich (Gemini) → build chunks → embed → validate. Produce `ContentNode[]` and `RetrievalChunk[]`. |
| **Modules** | `core/types.ts` (`BookMeta`, `SourceFile`, `PipelineResult`, `StageResult`), `core/pipeline.interface.ts` (`IPipelineService`), `domain/pipeline.service.ts`, `domain/stages/{parse,enrich,build,embed,validate}.stage.ts`, `data/ingestion.repository.ts`, `ui/upload-page.tsx`, `api/upload.route.ts`, `api/books/*`. |
| **Public Interfaces** | `IPipelineService { run(input, hooks): Promise<PipelineResult> }`, `IIngestionRepository { save(input: SaveInput): Promise<void>; getBook(id): Promise<BookDTO|null> }`. |
| **Dependencies** | `shared/ai` (Gemini enrich + embed), `shared/storage` (save results), `shared/util/markdown`, `shared/util/chunking`, `shared/db` (schema), `review` (publish triggers re-embed status), `qa` (generates reference questions after ingestion). |
| **App Router Integration** | `app/upload/page.tsx` → re-exports `features/ingestion/ui/upload-page.tsx`. `app/api/upload/route.ts` → re-exports handler. `app/api/books/[id]/*` → re-exports review/ingestion handlers. |
| **Feature Flag** | `FEATURE_INGESTION` — default `enabled`. When `disabled`, `/upload` and `/api/upload` return 410 Gone; book detail pages still render read-only via `review`. |

### 3.2 Storage (Backend Management & Jobs)

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Manage the active storage backend (Firestore/Postgres/SQLite), run background maintenance jobs (drift scan, re-embedding, retention), and schema migrations. The *repository abstraction* itself lives in `shared/storage`; this feature is the **admin control plane** over it. |
| **Modules** | `core/backend.interface.ts`, `data/runtime.ts` (active backend flag + cache), `domain/backend.service.ts`, `domain/drift.service.ts`, `domain/reembedding.service.ts`, `domain/retention.service.ts`, `api/jobs/*`, `api/schema-migration.route.ts`. |
| **Public Interfaces** | `IStorageAdminService { getActiveBackend(): BackendChoice; setActiveBackend(b): Promise<void> }`, `IDriftService { scan(): Promise<DriftRow[]> }`, `IReembeddingService { reembedBook(id): Promise<void> }`. |
| **Dependencies** | `shared/storage` (repository factory), `shared/db` (schema), `ingestion` (re-embed needs chunk data), `settings` (backend choice persisted there). |
| **App Router Integration** | `app/api/jobs/{drift,reembed,retention}/route.ts` → re-export. `app/api/schema-migration/route.ts` → re-export. |
| **Feature Flag** | `FEATURE_STORAGE_ADMIN` — default `enabled`. Disabling blocks job endpoints but the app still reads/writes via `shared/storage` (the abstraction is always available). |

### 3.3 Search

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Hybrid retrieval: keyword (FTS5/tsvector), semantic (vector), and hybrid (weighted RRF fusion). Returns ranked chunks and nodes with snippets. |
| **Modules** | `core/types.ts` (`SearchMode`, `SearchParams`, `SearchHit`, `NodeSearchHit`), `core/search.interface.ts` (`ISearchService`), `data/search.repository.ts`, `domain/search.service.ts`, `ui/search-page.tsx`, `ui/components/*`, `api/search.route.ts`. |
| **Public Interfaces** | `ISearchService { search(params: SearchParams): Promise<SearchResult> }`. |
| **Dependencies** | `shared/ai` (embedQuery), `shared/storage` (semantic + keyword repo methods), `shared/util/ranking` (RRF), `shared/util/arabic-text` (snippet/keywords), `shared/db` (books table for filters). |
| **App Router Integration** | `app/search/page.tsx` → re-exports `features/search/ui/search-page.tsx`. `app/api/search/route.ts` → re-export. |
| **Feature Flag** | `FEATURE_SEARCH` — default `enabled`. When `disabled`, `/search` shows "Search is currently disabled"; `/api/search` returns 503. |

### 3.4 Review & Remediation

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Present the parsed content tree for human review, surface validation findings, offer auto-fix proposals, apply approved fixes, and publish books (flip status to `published`). |
| **Modules** | `core/types.ts` (`RemediationItem`, `AutoFixKind`), `core/review.interface.ts` (`IReviewService`, `IRemediationService`), `data/review.repository.ts` (audit logs, node updates), `domain/remediation.service.ts`, `domain/review.service.ts`, `ui/review-tree.tsx`, `ui/remediation-panel.tsx`, `ui/publish-controls.tsx`, `ui/book-detail-page.tsx`, `ui/books-list-page.tsx`, `api/books/[id]/{route,node,publish,remediate}.route.ts`, `api/books/exists.route.ts`. |
| **Public Interfaces** | `IReviewService { getBookTree(id): Promise<ReviewTree>; publishBook(id): Promise<void> }`, `IRemediationService { buildItems(findings, nodes, chunks): RemediationItem[]; applyFix(bookId, item): Promise<void> }`. |
| **Dependencies** | `shared/storage` (load/update books, nodes, chunks), `shared/db` (audit logs), `ingestion` (book DTOs), `qa` (QA panel embedded in book detail). |
| **App Router Integration** | `app/books/page.tsx`, `app/books/[id]/page.tsx` and all sub-components → re-export from feature. |
| **Feature Flag** | `FEATURE_REVIEW` — default `enabled`. When `disabled`, book list/detail return 410; publish/remediate endpoints return 503. |

### 3.5 Quality Assurance (QA)

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Generate ~50 reference questions per book from the node tree, embed them, run retrieval, and measure hit-rate@5 and MRT against expected paths. Persist results for re-evaluation after upgrades. |
| **Modules** | `core/types.ts` (`ReferenceQuestion`, `QaMetrics`), `core/qa.interface.ts` (`IQaService`), `data/qa.repository.ts` (`reference_questions` table), `domain/qa.service.ts`, `ui/qa-panel.tsx`, `api/qa/[id].route.ts`. |
| **Public Interfaces** | `IQaService { generate(nodes): ReferenceQuestion[]; save(bookId, questions): Promise<number>; evaluate(bookId): Promise<QaMetrics> }`. |
| **Dependencies** | `shared/ai` (embed query), `search` (uses `ISearchService` to retrieve top-k), `shared/db` (reference_questions table), `ingestion` (node tree input). |
| **App Router Integration** | `app/api/qa/[id]/route.ts` → re-export. QA panel rendered inside `review`'s book detail page. |
| **Feature Flag** | `FEATURE_QA` — default `enabled`. When `disabled`, the QA panel is hidden and `/api/qa/*` returns 503. Ingestion still works; QA is optional. |

### 3.6 Question Bank

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Import ministerial question JSON files (subject + sections + questions), validate with Zod, bulk upsert into the relational DB, and list/search questions. |
| **Modules** | `core/types.ts` (`QuestionBankJson`, `QuestionDTO`), `core/question-bank.interface.ts` (`IQuestionBankService`), `data/question-bank.repository.ts`, `domain/question-bank.service.ts`, `ui/question-bank-page.tsx`, `api/question-bank/route.ts`, `api/question-bank/upload/route.ts`. |
| **Public Interfaces** | `IQuestionBankService { importJson(json: unknown): Promise<ImportStats>; list(filters): Promise<QuestionDTO[]> }`. |
| **Dependencies** | `shared/db` (question_bank tables), `shared/util` (domain enums for validation). **No** dependency on ingestion/search/review. |
| **App Router Integration** | `app/question-bank/page.tsx` → re-export. `app/api/question-bank/*` → re-export. |
| **Feature Flag** | `FEATURE_QUESTION_BANK` — default `enabled`. Fully independent; disabling hides the nav entry and returns 503 on API. |

### 3.7 Curriculum Import

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Accept simplified Markdown curriculum files (frontmatter + lessons), parse them into `CurriculumLesson[]`, and persist as a lightweight curriculum record (distinct from the full ingestion pipeline). |
| **Modules** | `core/types.ts` (`CurriculumFrontmatter`, `CurriculumLesson`), `core/curriculum.interface.ts` (`ICurriculumService`), `data/curriculum.repository.ts`, `domain/curriculum.service.ts`, `ui/curriculum-page.tsx`, `api/curriculum/upload.route.ts`. |
| **Public Interfaces** | `ICurriculumService { parse(markdown: string): CurriculumLesson[]; save(input): Promise<void> }`. |
| **Dependencies** | `shared/util` (gray-matter parsing), `shared/db`. Optionally feeds into `ingestion` if the simplified import should trigger the full pipeline. |
| **App Router Integration** | `app/curriculum/page.tsx` → re-export. `app/api/curriculum/upload/route.ts` → re-export. |
| **Feature Flag** | `FEATURE_CURRICULUM` — default `enabled`. Independent of ingestion; can be disabled separately. |

### 3.8 Configuration & Settings

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Persist and apply admin settings: active storage backend, Firebase service account JSON, Gemini API key, Gemini LLM model. Reload runtime flags on save. |
| **Modules** | `core/types.ts` (`AppSettings`, `BackendChoice`), `core/settings.interface.ts` (`ISettingsService`), `data/settings.repository.ts` (`app_settings` table), `domain/settings.service.ts`, `ui/settings-page.tsx`, `ui/settings-form.tsx`, `api/settings/{route,test,test-gemini}.route.ts`. |
| **Public Interfaces** | `ISettingsService { load(): Promise<AppSettings>; save(settings): Promise<void>; testBackend(): Promise<TestResult>; testGemini(): Promise<TestResult> }`. |
| **Dependencies** | `shared/db` (app_settings), `shared/storage` (runtime flag reset), `shared/ai` (runtime key/model set), `shared/auth` (firebase SA). |
| **App Router Integration** | `app/settings/page.tsx` → re-export. `app/api/settings/*` → re-export. |
| **Feature Flag** | `FEATURE_SETTINGS` — default `enabled`. Disabling hides the settings page (admin only anyway). The underlying settings still apply at boot. |

### 3.9 Auth & Identity

| Aspect | Detail |
|--------|--------|
| **Responsibility** | Edge-safe session token creation/verification (Web Crypto), opt-in admin password gate, middleware-based route protection. |
| **Modules** | `core/types.ts` (`Session`, `AuthConfig`), `core/auth.interface.ts` (`IAuthService`), `domain/auth.service.ts`, `ui/login-page.tsx`, `middleware.ts` (feature-aware: consults flag registry). |
| **Public Interfaces** | `IAuthService { isEnabled(): boolean; makeToken(password): Promise<string>; verifyToken(token, password): Promise<boolean> }`. |
| **Dependencies** | `core/feature-flags` (to know which routes belong to disabled features), `core/config/env`. **No** DB dependency (stateless). |
| **App Router Integration** | `src/middleware.ts` → re-exports `features/auth/middleware.ts`. `app/login/page.tsx` → re-export. |
| **Feature Flag** | `FEATURE_AUTH` — default `enabled`. When `disabled`, middleware passes all requests through (open mode) — useful for local/sandbox. Auth is also naturally opt-in via `ADMIN_PASSWORD` env. |

---

## 4. Feature Flags System

### 4.1 FeatureFlagRegistry Design

```typescript
// src/core/feature-flags/types.ts
export type FeatureId =
  | "ingestion" | "storage" | "search" | "review" | "qa"
  | "question-bank" | "curriculum" | "settings" | "auth";

export type FeatureState = "enabled" | "disabled" | "maintenance";

export interface FeatureManifest {
  id: FeatureId;
  name: string;                       // human-readable (Arabic)
  description: string;
  defaultState: FeatureState;
  routes: string[];                   // e.g. ["/upload", "/api/upload"]
  apiRoutes: string[];                // e.g. ["/api/upload"]
  dependsOn: FeatureId[];             // soft dependencies for startup ordering
  register?: (container: DIContainer) => void;  // DI registrations
}

// src/core/feature-flags/registry.ts
export class FeatureFlagRegistry {
  private manifests = new Map<FeatureId, FeatureManifest>();
  private states = new Map<FeatureId, FeatureState>();

  register(manifest: FeatureManifest): void { /* ... */ }

  getState(id: FeatureId): FeatureState {
    // 1. env override: process.env[`FEATURE_${id.toUpperCase()}`]
    // 2. runtime DB-backed override (loaded at boot, hot-reloadable)
    // 3. manifest.defaultState
  }

  isEnabled(id: FeatureId): boolean { return this.getState(id) === "enabled"; }
  isMaintenance(id: FeatureId): boolean { return this.getState(id) === "maintenance"; }

  /** Returns the set of route patterns that should be blocked. */
  blockedRoutes(): string[] { /* union of apiRoutes for disabled/maintenance features */ }

  /** Hot-reload states from DB (called by settings save). */
  async reloadFromDb(): Promise<void> { /* ... */ }
}
```

### 4.2 Registering a New Feature

1. Create `src/features/<name>/manifest.ts` exporting a `FeatureManifest`.
2. Add the `FeatureId` to the union in `types.ts`.
3. Register the manifest in the app bootstrap (`src/core/feature-flags/index.ts` imports all manifests).
4. Add `FEATURE_<NAME>` to `.env.example` with the default state.
5. The DI container calls `manifest.register(container)` only when the feature is `enabled`.

### 4.3 Disabling a Feature Without Breaking the App

- **Middleware** (`features/auth/middleware.ts`) calls `registry.blockedRoutes()` and short-circuits matching routes to a `503 Service Unavailable` JSON (for API) or redirects to a `/disabled` page (for UI).
- **DI container** does **not** resolve services for disabled features. Callers that depend on an optional feature receive `null` or a `FeatureDisabledError`.
- **App Router pages** check `registry.isEnabled(id)` at the top and render a `<FeatureDisabled />` placeholder instead of the real component. This avoids importing the feature's heavy modules when disabled (code-splitting benefit).
- **Inter-feature calls** use a safe accessor: `container.tryResolve<ISearchService>("ISearchService")` returns `null` if search is disabled; the caller degrades gracefully.

### 4.4 Integration with Middleware and App Router

```mermaid
flowchart LR
    Req["Incoming Request"] --> MW["middleware.ts"]
    MW --> Reg["FeatureFlagRegistry"]
    Reg --> Check{"Route in blockedRoutes?"}
    Check -->|Yes| Block["503 / redirect to /disabled"]
    Check -->|No| Next["NextResponse.next"]
    Next --> Router["App Router page"]
    Router --> FlagCheck{"Feature enabled?"}
    FlagCheck -->|Yes| Feature["Feature UI component"]
    FlagCheck -->|No| Placeholder["FeatureDisabled placeholder"]
```

---

## 5. Dependency Injection Container

### 5.1 Simple DI Container Design

A lightweight, type-safe container — no external library. Uses Symbol-based tokens.

```typescript
// src/core/di/tokens.ts
export const TOKENS = {
  IPipelineService: Symbol("IPipelineService"),
  ISearchService: Symbol("ISearchService"),
  IReviewService: Symbol("IReviewService"),
  IRemediationService: Symbol("IRemediationService"),
  IQaService: Symbol("IQaService"),
  IQuestionBankService: Symbol("IQuestionBankService"),
  ICurriculumService: Symbol("ICurriculumService"),
  ISettingsService: Symbol("ISettingsService"),
  IAuthService: Symbol("IAuthService"),
  IStorageAdminService: Symbol("IStorageAdminService"),
  StorageRepository: Symbol("StorageRepository"),
  AiClient: Symbol("AiClient"),
  DbClient: Symbol("DbClient"),
} as const;

// src/core/di/container.ts
export type Lifecycle = "singleton" | "transient" | "request";

export class DIContainer {
  private singletons = new Map<symbol, unknown>();
  private factories = new Map<symbol, { factory: () => unknown; lifecycle: Lifecycle }>();

  register<T>(token: symbol, factory: () => T, lifecycle: Lifecycle = "singleton"): void {
    this.factories.set(token, { factory, lifecycle });
  }

  resolve<T>(token: symbol): T {
    const entry = this.factories.get(token);
    if (!entry) throw new Error(`No registration for token ${String(token)}`);
    if (entry.lifecycle === "singleton") {
      if (!this.singletons.has(token)) this.singletons.set(token, entry.factory());
      return this.singletons.get(token) as T;
    }
    return entry.factory() as T; // transient / request
  }

  tryResolve<T>(token: symbol): T | null {
    if (!this.factories.has(token)) return null;
    return this.resolve<T>(token);
  }

  /** Request-scoped: creates a child container for a single request. */
  createScope(): DIContainer { /* shallow copy with empty singletons */ }
}
```

### 5.2 Registering and Resolving

Each feature's `manifest.ts` contains a `register(container)` function:

```typescript
// features/search/manifest.ts
export const searchManifest: FeatureManifest = {
  id: "search",
  name: "البحث",
  description: "البحث الهجين في المحتوى",
  defaultState: "enabled",
  routes: ["/search"],
  apiRoutes: ["/api/search"],
  dependsOn: [],
  register: (c) => {
    c.register(TOKENS.ISearchService, () =>
      new SearchService(c.resolve(TOKENS.StorageRepository), c.resolve(TOKENS.AiClient))
    );
  },
};
```

The app bootstrap (`src/core/di/bootstrap.ts`) iterates all manifests and, for each **enabled** feature, calls `manifest.register(container)`. Shared infra (DB, AI, storage) is registered first.

### 5.3 Service Lifecycles

| Lifecycle | Use Case | Examples |
|-----------|----------|----------|
| **singleton** | Stateless or shared-state services; expensive-to-construct clients. | `DbClient`, `AiClient`, `StorageRepository`, `SettingsService`, `SearchService`. |
| **transient** | Lightweight, stateless, created fresh each call. | `RemediationService` (pure functions), `QaService` generators. |
| **request** | Per-request state (e.g., audit context, transaction). | A request-scoped `ReviewContext` carrying the current reviewer ID and DB transaction. Created via `container.createScope()` in API route handlers. |

---

## 6. Migration Plan

The migration is **incremental and non-breaking**. We use the **Strangler Fig** pattern: new feature modules are built alongside the old `src/lib/` code, and the app router is gradually re-pointed to the new modules. The old code is deleted only after its feature is fully migrated and verified.

### 6.1 Migration Order

The order is chosen to migrate **foundational/shared** pieces first, then **leaf features** with the fewest dependencies, then **dependent features**.

```mermaid
flowchart TD
    P0["Phase 0: Scaffold core/ + shared/ + DI + Flags"]
    P1["Phase 1: Migrate shared infra (db, storage, ai, auth, util)"]
    P2["Phase 2: Migrate leaf features (question-bank, curriculum, settings)"]
    P3["Phase 3: Migrate search (depends on shared/ai + storage)"]
    P4["Phase 4: Migrate ingestion (depends on shared/ai + storage + util)"]
    P5["Phase 5: Migrate review + qa (depend on ingestion + search)"]
    P6["Phase 6: Migrate storage-admin jobs (depend on ingestion)"]
    P7["Phase 7: Wire feature-aware middleware + delete old src/lib"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6 --> P7
```

### 6.2 Phase Details & Verification Checkpoints

#### Phase 0 — Scaffold (no behavior change)
- Create `src/core/` (types, errors, logger, config, feature-flags, di).
- Create `src/shared/` as **empty re-export shims** that currently point to `src/lib/*` and `src/db/*` (so new code can import from `shared/` while old code remains).
- Create empty `src/features/*/` directories with `manifest.ts` stubs (all features `disabled` by default during migration).
- **Checkpoint:** `npm run typecheck` passes; app runs identically.

#### Phase 1 — Migrate Shared Infrastructure
- Move `src/db/*` → `src/shared/db/*` (keep `src/db/index.ts` as a re-export shim for old imports).
- Move `src/lib/storage/*` → `src/shared/storage/*`; `src/lib/ai*.ts` → `src/shared/ai/*`; `src/lib/auth.ts` → `src/shared/auth/*`; `src/lib/util.ts`, `markdown.ts`, `chunking.ts`, `ranking.ts`, `arabic-text.ts` → `src/shared/util/*`.
- Register shared infra in the DI container.
- **Checkpoint:** All old `src/lib/*` files now import from `src/shared/*` via shims; typecheck + full app run pass.

#### Phase 2 — Leaf Features (no cross-feature deps)
- Migrate `question-bank`, `curriculum`, `settings` — each has only `shared/db` + `shared/util` deps.
- For each: create `core/`, `data/`, `domain/`, `ui/`, `api/`, `manifest.ts`. Move logic from `src/lib/<name>.ts`. Re-point the corresponding `app/` routes to re-export from the feature.
- Flip the feature flag to `enabled`.
- **Checkpoint per feature:** The feature's page + API work; old `src/lib/<name>.ts` is now unused (delete or leave as shim).

#### Phase 3 — Search
- Migrate `src/lib/search.ts` → `features/search/domain/search.service.ts`.
- Move `src/app/search/*` → `features/search/ui/*`.
- Register `ISearchService` in DI.
- **Checkpoint:** `/search` and `/api/search` return identical results to pre-migration.

#### Phase 4 — Ingestion
- Migrate `src/lib/pipeline.ts` (565 lines) → `features/ingestion/domain/pipeline.service.ts` + stage files.
- Move `src/app/upload/*`, `src/app/api/upload/*`, `src/app/api/books/*` (ingestion-owned routes).
- **Checkpoint:** Upload a sample Markdown file end-to-end; verify nodes + chunks + embeddings match pre-migration output.

#### Phase 5 — Review & QA
- Migrate `src/lib/remediation.ts` → `features/review/domain/remediation.service.ts`.
- Move `src/app/books/*` → `features/review/ui/*`.
- Migrate `src/lib/qa.ts` → `features/qa/domain/qa.service.ts`; move `QaPanel.tsx`.
- QA depends on `ISearchService` (resolved via DI) — verify the cross-feature call works through the interface.
- **Checkpoint:** Book detail page renders tree + remediation + QA panel; publish flow works.

#### Phase 6 — Storage Admin & Jobs
- Migrate `src/lib/reembedding.ts`, drift/retention job handlers → `features/storage/domain/*`.
- Move `src/app/api/jobs/*` and `src/app/api/schema-migration/*`.
- **Checkpoint:** Run drift scan + re-embed job; verify behavior.

#### Phase 7 — Feature-Aware Middleware & Cleanup
- Replace `src/middleware.ts` with `features/auth/middleware.ts` that consults `FeatureFlagRegistry`.
- Delete all remaining `src/lib/*` files (now empty shims) and `src/db/*` shims.
- Remove re-export shims in `src/app/` if features are imported directly (or keep shims — they're cheap).
- **Checkpoint:** Full regression: upload → review → publish → search → QA → question-bank import → settings change → job run. All pass.

### 6.3 Safety Strategy

- **Dual-running:** During each phase, the old and new code can coexist. The app router is re-pointed **one route at a time** to the new feature module. If something breaks, revert the single route file.
- **Feature flags as a safety net:** A migrated feature can be flipped to `disabled` via env var if it misbehaves in production, falling back to the old code path (during the transition, old code remains until Phase 7).
- **No big-bang:** At no point is the app broken. Every phase ends with a working app.

---

## 7. Architecture Rules & Conventions

### 7.1 Import Rules (Enforced by ESLint)

| Importer → Importee | Allowed? | Rule |
|---------------------|----------|------|
| `features/A/**` → `features/A/**` (own internals) | ✅ | Always |
| `features/A/**` → `features/A/core/*.interface.ts` | ✅ | Own public interface |
| `features/A/**` → `features/B/core/*.interface.ts` | ✅ | Cross-feature via interface only |
| `features/A/**` → `features/B/domain/**` or `data/**` or `ui/**` | ❌ | **Forbidden** — breaks isolation |
| `features/**` → `src/shared/**` | ✅ | Shared infra |
| `features/**` → `src/core/**` | ✅ | Primitives |
| `src/shared/**` → `src/features/**` | ❌ | Shared must not depend on features |
| `src/core/**` → `src/features/**` or `src/shared/**` | ❌ | Core is dependency-free |
| `src/app/**` → `features/*/ui/**` or `features/*/api/**` | ✅ | Thin delegation only |
| `src/app/**` → `src/lib/**` | ❌ | After migration, `src/lib` is gone |

These rules are enforced with `eslint-plugin-import` `no-restricted-paths` or a custom ESLint rule keyed on path patterns.

### 7.2 Naming Conventions

| Element | Convention | Example |
|---------|-----------|---------|
| Feature directory | `kebab-case` | `question-bank/` |
| Interface file | `<feature>.interface.ts` | `search.interface.ts` |
| Interface name | `I<Feature>Service` | `ISearchService` |
| Service file | `<feature>.service.ts` | `search.service.ts` |
| Repository file | `<feature>.repository.ts` | `search.repository.ts` |
| Route handler | `<name>.route.ts` | `search.route.ts` |
| UI page | `<name>-page.tsx` | `search-page.tsx` |
| UI component | `<name>.tsx` (kebab-case) | `chunk-result-card.tsx` |
| DI token | `I<Name>` in `TOKENS` | `TOKENS.ISearchService` |
| Feature flag env var | `FEATURE_<NAME>` (upper-kebab) | `FEATURE_QUESTION_BANK` |
| Zod schema | `<Name>Schema` | `QuestionBankJsonSchema` |
| Type | `<Name>` (PascalCase) | `SearchHit` |

### 7.3 File Organization Rules

1. **One service per file.** A `*.service.ts` exports exactly one class implementing one interface.
2. **Interfaces in `core/`.** Every public interface lives in `features/<name>/core/`. Domain/data files implement it.
3. **No barrel files in features.** Each import specifies the exact file. (Barrels encourage accidental coupling.) `shared/` may use index barrels for infra.
4. **`manifest.ts` is the only outward-facing registration point.** It declares the feature's id, flag, routes, and DI registrations.
5. **Co-locate tests.** `features/<name>/domain/__tests__/<name>.service.test.ts`.
6. **`README.md` per feature** documenting responsibility, interfaces, dependencies, and flag name.
7. **App Router pages are ≤10 lines.** They import and re-export; they do not contain logic.

---

## 8. Inter-Domain Dependency Graph

The diagram below shows **compile-time dependencies** (which feature imports another feature's interface). Arrows point from the **dependent** to the **dependency**.

```mermaid
flowchart TD
    Auth["auth"]
    Settings["settings"]
    Storage["storage-admin"]
    Ingestion["ingestion"]
    Search["search"]
    Review["review"]
    QA["qa"]
    QB["question-bank"]
    Curriculum["curriculum"]

    Ingestion --> Search
    Ingestion --> QA
    Review --> Ingestion
    Review --> QA
    QA --> Search
    Storage --> Ingestion
    Settings --> Storage
    Settings --> Auth

    QB -.->|no deps| QB
    Curriculum -.->|no deps| Curriculum
    Auth -.->|no deps| Auth
```

### 8.1 Dependency Summary Table

| Feature | Depends On (feature interfaces) | Depended On By |
|---------|--------------------------------|----------------|
| `auth` | (none) | `settings` |
| `settings` | `auth` (firebase SA), `storage` (backend) | (none) |
| `storage-admin` | `ingestion` (re-embed) | `settings` |
| `ingestion` | `search` (optional, for post-ingest verify), `qa` (generates ref questions) | `review`, `storage-admin` |
| `search` | (none — uses shared/ai + shared/storage) | `ingestion`, `qa`, `review` |
| `review` | `ingestion`, `qa` | (none) |
| `qa` | `search` (retrieval for evaluation) | `ingestion`, `review` |
| `question-bank` | (none) | (none) |
| `curriculum` | (none) | (none) |

### 8.2 Acyclicity Verification

Tracing the graph:

- `auth` → ∅
- `question-bank` → ∅
- `curriculum` → ∅
- `search` → ∅
- `qa` → `search` → ∅ ✅
- `ingestion` → `search`, `qa` → ... → ∅ ✅
- `review` → `ingestion`, `qa` → ... → ∅ ✅
- `storage-admin` → `ingestion` → ... → ∅ ✅
- `settings` → `storage-admin`, `auth` → ... → ∅ ✅

**No cycles exist.** The dependency graph is a **DAG** (Directed Acyclic Graph). The topological order is:

```
auth, question-bank, curriculum, search
  → qa
    → ingestion
      → review
      → storage-admin
        → settings
```

This order is used by the DI bootstrap to register services (dependencies before dependents).

### 8.3 Enforcement

To guarantee acyclicity is maintained over time:

1. **ESLint `no-restricted-paths`** prevents importing another feature's internals (only `core/*.interface.ts` is allowed).
2. **A CI script** (`scripts/check-feature-deps.ts`) parses all `import ... from "@/features/..."` statements, builds the dependency graph, and fails the build if a cycle is detected.
3. **The DI bootstrap** registers in topological order; a circular `dependsOn` would throw at startup.

---

*End of document.*