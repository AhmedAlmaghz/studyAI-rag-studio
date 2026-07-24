import type { Client } from "@libsql/client";

/**
 * Zero-config local schema bootstrap for SQLite. Runs CREATE TABLE IF NOT EXISTS
 * for every table so `local.db` is ready on first run with no migration step.
 * Kept in sync with schema.sqlite.ts.
 */
const DDL = [
    `CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    country_id TEXT NOT NULL,
    grade_id TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'processing',
    version INTEGER NOT NULL DEFAULT 1,
    embedding_version TEXT NOT NULL DEFAULT 'v1',
    error_summary TEXT,
    reviewer_id TEXT,
    stats TEXT NOT NULL DEFAULT '{}',
    findings TEXT NOT NULL DEFAULT '[]',
    raw_source TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS book_versions (
    version_id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    approved_by TEXT,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    node_count INTEGER NOT NULL DEFAULT 0,
    embedding_version TEXT NOT NULL DEFAULT 'v1',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS nodes (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    raw_before TEXT NOT NULL DEFAULT '',
    page_number INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,
    parent_id TEXT,
    path TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    source_line_start INTEGER,
    source_line_end INTEGER,
    is_split INTEGER NOT NULL DEFAULT 0,
    split_index INTEGER NOT NULL DEFAULT 0,
    needs_re_embedding INTEGER NOT NULL DEFAULT 0,
    embedding_version TEXT NOT NULL DEFAULT 'v1',
    contextual_summary TEXT,
    search_text TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS chunks (
    chunk_id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    text TEXT NOT NULL,
    full_text TEXT NOT NULL DEFAULT '',
    contextual_summary TEXT NOT NULL,
    embedding TEXT,
    embedding_version TEXT NOT NULL DEFAULT 'v1',
    task_type_used TEXT NOT NULL DEFAULT 'RETRIEVAL_DOCUMENT',
    country_id TEXT NOT NULL,
    grade_id TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    unit_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    section_type TEXT NOT NULL,
    page_number INTEGER,
    source_node_id TEXT NOT NULL,
    keywords TEXT NOT NULL DEFAULT '[]',
    token_count INTEGER NOT NULL DEFAULT 0,
    content_hash TEXT NOT NULL,
    needs_re_embedding INTEGER NOT NULL DEFAULT 0,
    search_text TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS stage_results (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    book_id TEXT NOT NULL,
    stage TEXT NOT NULL,
    status TEXT NOT NULL,
    items_processed INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    message TEXT,
    warnings TEXT NOT NULL DEFAULT '[]',
    errors TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    book_id TEXT NOT NULL,
    reviewer_id TEXT NOT NULL,
    action TEXT NOT NULL,
    node_id TEXT,
    diff TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS processing_jobs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    book_id TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    payload TEXT NOT NULL DEFAULT '{}',
    result TEXT NOT NULL DEFAULT '{}',
    error TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS reference_questions (
    book_id TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    question TEXT NOT NULL,
    expected_path TEXT,
    PRIMARY KEY (book_id, "index")
  )`,
    `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    // ---- Question Bank (Phase 9) — ministerial question bank tables.
    `CREATE TABLE IF NOT EXISTS question_bank_subjects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    country_id TEXT NOT NULL DEFAULT 'ye',
    grade_id TEXT NOT NULL DEFAULT 'g12_sc',
    total_questions_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS question_bank_sections (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    title TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    questions_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE TABLE IF NOT EXISTS question_bank_questions (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    section_id TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options_json TEXT NOT NULL DEFAULT '[]',
    correct_option_index INTEGER NOT NULL DEFAULT 0,
    explanation TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'MEDIUM',
    year INTEGER,
    term_name TEXT NOT NULL DEFAULT '',
    is_ministerial INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  )`,
    `CREATE INDEX IF NOT EXISTS idx_qb_questions_subject ON question_bank_questions(subject_id)`,
    `CREATE INDEX IF NOT EXISTS idx_qb_questions_section ON question_bank_questions(section_id)`,
    `CREATE INDEX IF NOT EXISTS idx_qb_sections_subject ON question_bank_sections(subject_id)`,
    // ---- Phase 2: full-text search (FTS5) virtual tables ----
    // Mirrors the searchable columns of `chunks`. The actual searchable text is
    // the pre-normalized `search_text` column (Arabic normalized in JS at write
    // time), so the built-in `unicode61` tokenizer only needs to split on
    // whitespace/punctuation. Filter columns are UNINDEXED (stored but not
    // tokenized) so country/grade/subject/section/book filters can be applied
    // in the same MATCH query without a join. Populated from the app layer in
    // PostgresRepository (insert/upsert/delete alongside `chunks`).
    `CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    chunk_id UNINDEXED,
    search_text,
    country_id UNINDEXED,
    grade_id UNINDEXED,
    subject_id UNINDEXED,
    section_type UNINDEXED,
    book_id UNINDEXED,
    tokenize = 'unicode61'
  )`,
    // Mirrors the searchable columns of `nodes` (title + content). Same approach
    // as chunks_fts: pre-normalized search_text + UNINDEXED filter columns.
    `CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
    node_id UNINDEXED,
    search_text,
    book_id UNINDEXED,
    tokenize = 'unicode61'
  )`,
];

/**
 * Add a column to an existing SQLite table if it is not already present.
 * SQLite's `ALTER TABLE ADD COLUMN` has no `IF NOT EXISTS`, so we probe
 * `pragma_table_info` first. Used to evolve pre-Phase-2 `local.db` files
 * in place during the zero-config bootstrap (no separate migration step).
 */
async function addColumnIfMissing(
    client: Client,
    table: string,
    column: string,
    definition: string,
): Promise<void> {
    const res = await client.execute({
        sql: `SELECT name FROM pragma_table_info(?) WHERE name = ?`,
        args: [table, column],
    });
    if ((res.rows ?? []).length === 0) {
        await client.execute(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
    }
}

/**
 * Zero-config local schema bootstrap for SQLite. Runs CREATE TABLE IF NOT
 * EXISTS for every table (and CREATE VIRTUAL TABLE IF NOT EXISTS for the FTS5
 * full-text tables) so `local.db` is ready on first run with no migration step.
 * Also evolves pre-existing databases by adding any new columns added in later
 * phases (search_text) so a stale `local.db` keeps working. Kept in sync with
 * schema.sqlite.ts.
 *
 * Concurrency hardening (Phase 9 follow-up): during `next build` the page-data
 * collector forks up to 3 workers, each of which imports `src/db/index.ts` and
 * triggers this function. Without serialization, three concurrent
 * `CREATE TABLE`/`CREATE INDEX` statements on the same file can race and
 * surface as `SQLITE_BUSY: database is locked` (especially on Windows where
 * file locks are stricter than POSIX). We address that with:
 *   1. `PRAGMA journal_mode = WAL`     — allows concurrent readers + 1 writer
 *   2. `PRAGMA busy_timeout = 5000`    — wait up to 5s for the lock instead of
 *                                       failing immediately
 *   3. `BEGIN IMMEDIATE` transaction   — acquires the RESERVED lock at the
 *                                       start, so the rest of the DDL runs
 *                                       atomically and other workers queue up
 *                                       instead of erroring out.
 * Idempotent and safe on every cold start — the WAL pragma persists in the DB
 * header, so subsequent boots skip the switch and only see `BEGIN IMMEDIATE`.
 */
/**
 * Returns true when the current Node process is the `next build` worker that
 * collects page data / generates static pages. During that phase, Next.js
 * forks up to 3 workers, each importing `src/db/index.ts` in isolation. Even
 * with WAL + busy_timeout, three concurrent `CREATE TABLE`/`CREATE INDEX`
 * writers on the same `local.db` race and surface as `SQLITE_BUSY_RECOVERY`
 * (rawCode 261) because libsql's IPC layer does not honour SQLite's busy
 * retry the same way the embedded engine does.
 *
 * Skipping the bootstrap here is safe because:
 *   - `local.db` is a developer convenience file. Production uses PostgreSQL.
 *   - Static page generation never *writes* to the DB; it only reads schema
 *     metadata. The same SQL runs at `next start` (and at `next dev`) where
 *     the bootstrap is allowed to run again, keeping the file fresh.
 *   - When the file is missing entirely, `next build` still succeeds; the
 *     first `next dev` or `next start` will create it.
 */
function isNextBuildPhase(): boolean {
    // `NEXT_PHASE` is the canonical hook. Fall back to argv for safety.
    return (
        process.env.NEXT_PHASE === "phase-production-build" ||
        process.argv.some((a) => a === "build" || a.endsWith("/build"))
    );
}

export async function ensureSqliteSchema(client: Client): Promise<void> {
    // Skip the DDL pass during `next build` — see isNextBuildPhase() above.
    if (isNextBuildPhase()) return;

    // PRAGMAs first — they must run outside any transaction. WAL is sticky so
    // this is a no-op after the first successful boot, but we set it every time
    // for resilience against a deleted -wal/-shm sidecar.
    await client.execute("PRAGMA journal_mode = WAL");
    await client.execute("PRAGMA busy_timeout = 5000");

    // Serialized DDL pass. `BEGIN IMMEDIATE` reserves the writer slot so
    // concurrent workers from `next dev` (HMR reloads, route handlers) queue
    // up via `busy_timeout` instead of failing with `SQLITE_BUSY`. CREATE TABLE
    // IF NOT EXISTS keeps this idempotent across repeated calls.
    await client.execute("BEGIN IMMEDIATE");
    try {
        for (const stmt of DDL) {
            await client.execute(stmt);
        }
        // Phase 2 evolution: add search_text to chunks/nodes if a pre-Phase-2
        // local.db already exists (CREATE TABLE IF NOT EXISTS won't alter it).
        await addColumnIfMissing(client, "chunks", "search_text", "search_text TEXT NOT NULL DEFAULT ''");
        await addColumnIfMissing(client, "nodes", "search_text", "search_text TEXT NOT NULL DEFAULT ''");
        await client.execute("COMMIT");
    } catch (err) {
        // Best-effort rollback; ignore secondary errors so the original is
        // surfaced clearly to the caller.
        try {
            await client.execute("ROLLBACK");
        } catch {
            /* ignore */
        }
        throw err;
    }
}