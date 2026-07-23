import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { IS_SQLITE } from "@/db/dialect";
import { chunks as chunksTable, nodes as nodesTable } from "@/db/schema";
import { buildChunkSearchText, buildNodeSearchText } from "@/lib/arabic-text";
import { resetFtsAvailabilityCache } from "@/lib/storage/postgres";

/**
 * Phase 2 FTS schema migration. Idempotent — safe to run multiple times.
 *
 * Steps:
 *  1. Add the `search_text` column to `chunks` and `nodes` (ALTER TABLE ADD
 *     COLUMN; a no-op if the column already exists).
 *  2. Backfill `search_text` for existing rows by normalizing their text in
 *     JS (only rows where search_text is empty/NULL, so re-runs are cheap).
 *  3. SQLite: create the FTS5 virtual tables (CREATE VIRTUAL TABLE IF NOT
 *     EXISTS) and repopulate them from `chunks`/`nodes`.
 *  4. Postgres: create the GIN expression indexes on
 *     to_tsvector('simple', search_text) (CREATE INDEX IF NOT EXISTS).
 *
 * Returns a per-step report so the API endpoint can show what happened.
 */
export interface MigrationStepResult {
    step: string;
    status: "ok" | "skipped" | "error";
    detail: string;
}

export interface FtsMigrationReport {
    dialect: "sqlite" | "postgres";
    steps: MigrationStepResult[];
    backfilledChunks: number;
    backfilledNodes: number;
}

/** True if the named column exists on the named table (SQLite or Postgres). */
async function columnExists(table: string, column: string): Promise<boolean> {
    if (IS_SQLITE) {
        const r = await db.execute(
            sql`SELECT name FROM pragma_table_info(${table}) WHERE name = ${column}`,
        );
        return (r.rows ?? []).length > 0;
    }
    const r = await db.execute(
        sql`SELECT column_name FROM information_schema.columns
        WHERE table_name = ${table} AND column_name = ${column}`,
    );
    return (r.rows ?? []).length > 0;
}

/** True if the named index exists (SQLite sqlite_master or pg_indexes). */
async function indexExists(indexName: string): Promise<boolean> {
    if (IS_SQLITE) {
        const r = await db.execute(
            sql`SELECT name FROM sqlite_master WHERE type='index' AND name=${indexName}`,
        );
        return (r.rows ?? []).length > 0;
    }
    const r = await db.execute(
        sql`SELECT indexname FROM pg_indexes WHERE indexname = ${indexName}`,
    );
    return (r.rows ?? []).length > 0;
}

/** True if the named table (incl. FTS5 virtual table) exists. */
async function tableExists(tableName: string): Promise<boolean> {
    if (IS_SQLITE) {
        const r = await db.execute(
            sql`SELECT name FROM sqlite_master WHERE type='table' AND name=${tableName}`,
        );
        return (r.rows ?? []).length > 0;
    }
    const r = await db.execute(
        sql`SELECT table_name FROM information_schema.tables WHERE table_name = ${tableName}`,
    );
    return (r.rows ?? []).length > 0;
}

/** Add a column if missing; report ok/skipped. */
async function addColumnIfMissing(
    table: string,
    column: string,
    definition: string,
): Promise<MigrationStepResult> {
    const exists = await columnExists(table, column);
    if (exists) {
        return { step: `addColumn:${table}.${column}`, status: "skipped", detail: "already exists" };
    }
    await db.execute(sql.raw(`ALTER TABLE ${table} ADD COLUMN ${definition}`));
    return { step: `addColumn:${table}.${column}`, status: "ok", detail: "added" };
}

/**
 * Backfill search_text for chunks whose value is empty/NULL. Normalization is
 * done in JS (buildChunkSearchText) so Arabic diacritics/letter variants are
 * collapsed consistently with query-time normalization. Runs in batches to
 * avoid loading the whole table into memory on large corpora.
 */
async function backfillChunksSearchText(): Promise<{ count: number; result: MigrationStepResult }> {
    const batchSize = 500;
    let total = 0;
    // Loop until no empty rows remain. Each iteration fetches a batch of ids +
    // the source fields, computes search_text, and updates them.
    for (; ;) {
        const rows = await db
            .select({
                chunkId: chunksTable.chunkId,
                text: chunksTable.text,
                contextualSummary: chunksTable.contextualSummary,
                keywords: chunksTable.keywords,
            })
            .from(chunksTable)
            .where(sql`(${chunksTable.searchText} IS NULL OR ${chunksTable.searchText} = '')`)
            .limit(batchSize);
        if (rows.length === 0) break;
        for (const r of rows) {
            const searchText = buildChunkSearchText(
                r.text,
                r.contextualSummary ?? "",
                r.keywords ?? [],
            );
            await db
                .update(chunksTable)
                .set({ searchText })
                .where(eq(chunksTable.chunkId, r.chunkId));
        }
        total += rows.length;
        if (rows.length < batchSize) break;
    }
    return {
        count: total,
        result: {
            step: "backfill:chunks.search_text",
            status: "ok",
            detail: `${total} rows backfilled`,
        },
    };
}

/** Backfill search_text for nodes (title + content). See backfillChunksSearchText. */
async function backfillNodesSearchText(): Promise<{ count: number; result: MigrationStepResult }> {
    const batchSize = 500;
    let total = 0;
    for (; ;) {
        const rows = await db
            .select({
                id: nodesTable.id,
                title: nodesTable.title,
                content: nodesTable.content,
            })
            .from(nodesTable)
            .where(sql`(${nodesTable.searchText} IS NULL OR ${nodesTable.searchText} = '')`)
            .limit(batchSize);
        if (rows.length === 0) break;
        for (const r of rows) {
            const searchText = buildNodeSearchText(r.title, r.content ?? "");
            await db
                .update(nodesTable)
                .set({ searchText })
                .where(eq(nodesTable.id, r.id));
        }
        total += rows.length;
        if (rows.length < batchSize) break;
    }
    return {
        count: total,
        result: {
            step: "backfill:nodes.search_text",
            status: "ok",
            detail: `${total} rows backfilled`,
        },
    };
}

/**
 * SQLite: create the FTS5 virtual tables (if missing) and repopulate them from
 * the chunks/nodes tables. Repopulation is a full rebuild (delete-all + insert
 * from the base table) so it stays idempotent and correct after backfill.
 */
async function rebuildSqliteFtsTables(): Promise<MigrationStepResult[]> {
    const results: MigrationStepResult[] = [];
    // Create virtual tables (idempotent).
    const chunksFtsExists = await tableExists("chunks_fts");
    if (!chunksFtsExists) {
        await db.execute(
            sql.raw(`CREATE VIRTUAL TABLE chunks_fts USING fts5(
        chunk_id UNINDEXED, search_text, country_id UNINDEXED, grade_id UNINDEXED,
        subject_id UNINDEXED, section_type UNINDEXED, book_id UNINDEXED,
        tokenize = 'unicode61'
      )`),
        );
        results.push({ step: "create:chunks_fts", status: "ok", detail: "created" });
    } else {
        results.push({ step: "create:chunks_fts", status: "skipped", detail: "already exists" });
    }
    const nodesFtsExists = await tableExists("nodes_fts");
    if (!nodesFtsExists) {
        await db.execute(
            sql.raw(`CREATE VIRTUAL TABLE nodes_fts USING fts5(
        node_id UNINDEXED, search_text, book_id UNINDEXED, tokenize = 'unicode61'
      )`),
        );
        results.push({ step: "create:nodes_fts", status: "ok", detail: "created" });
    } else {
        results.push({ step: "create:nodes_fts", status: "skipped", detail: "already exists" });
    }
    // Rebuild contents from the base tables.
    await db.execute(sql`DELETE FROM chunks_fts`);
    await db.execute(
        sql`INSERT INTO chunks_fts (chunk_id, search_text, country_id, grade_id, subject_id, section_type, book_id)
        SELECT chunk_id, search_text, country_id, grade_id, subject_id, section_type, book_id
        FROM ${chunksTable}`,
    );
    results.push({ step: "rebuild:chunks_fts", status: "ok", detail: "rebuilt from chunks" });
    await db.execute(sql`DELETE FROM nodes_fts`);
    await db.execute(
        sql`INSERT INTO nodes_fts (node_id, search_text, book_id)
        SELECT id, search_text, book_id FROM ${nodesTable}`,
    );
    results.push({ step: "rebuild:nodes_fts", status: "ok", detail: "rebuilt from nodes" });
    return results;
}

/** Postgres: create GIN expression indexes on to_tsvector('simple', search_text). */
async function createPostgresGinIndexes(): Promise<MigrationStepResult[]> {
    const results: MigrationStepResult[] = [];
    const chunksIdx = await indexExists("chunks_search_tsv_gin");
    if (!chunksIdx) {
        await db.execute(
            sql.raw(
                `CREATE INDEX chunks_search_tsv_gin ON chunks USING gin(to_tsvector('simple', search_text))`,
            ),
        );
        results.push({ step: "create:chunks_search_tsv_gin", status: "ok", detail: "created" });
    } else {
        results.push({ step: "create:chunks_search_tsv_gin", status: "skipped", detail: "already exists" });
    }
    const nodesIdx = await indexExists("nodes_search_tsv_gin");
    if (!nodesIdx) {
        await db.execute(
            sql.raw(
                `CREATE INDEX nodes_search_tsv_gin ON nodes USING gin(to_tsvector('simple', search_text))`,
            ),
        );
        results.push({ step: "create:nodes_search_tsv_gin", status: "ok", detail: "created" });
    } else {
        results.push({ step: "create:nodes_search_tsv_gin", status: "skipped", detail: "already exists" });
    }
    return results;
}

/**
 * Run the full Phase 2 FTS migration. Idempotent. Each sub-step is wrapped so
 * a failure in one step is reported but does not abort the others.
 */
export async function runFtsMigration(): Promise<FtsMigrationReport> {
    const steps: MigrationStepResult[] = [];
    let backfilledChunks = 0;
    let backfilledNodes = 0;

    // 1. Add search_text columns (idempotent).
    steps.push(
        await addColumnIfMissing("chunks", "search_text", "search_text TEXT NOT NULL DEFAULT ''"),
    );
    steps.push(
        await addColumnIfMissing("nodes", "search_text", "search_text TEXT NOT NULL DEFAULT ''"),
    );

    // 2. Backfill search_text for existing rows (only empty ones).
    try {
        const chunkRes = await backfillChunksSearchText();
        backfilledChunks = chunkRes.count;
        steps.push(chunkRes.result);
    } catch (e) {
        steps.push({
            step: "backfill:chunks.search_text",
            status: "error",
            detail: (e as Error).message,
        });
    }
    try {
        const nodeRes = await backfillNodesSearchText();
        backfilledNodes = nodeRes.count;
        steps.push(nodeRes.result);
    } catch (e) {
        steps.push({
            step: "backfill:nodes.search_text",
            status: "error",
            detail: (e as Error).message,
        });
    }

    // 3/4. Dialect-specific FTS infrastructure.
    if (IS_SQLITE) {
        try {
            steps.push(...(await rebuildSqliteFtsTables()));
        } catch (e) {
            steps.push({
                step: "rebuild:sqlite_fts",
                status: "error",
                detail: (e as Error).message,
            });
        }
    } else {
        try {
            steps.push(...(await createPostgresGinIndexes()));
        } catch (e) {
            steps.push({
                step: "create:postgres_gin",
                status: "error",
                detail: (e as Error).message,
            });
        }
    }

    // Invalidate the in-process FTS-availability cache so the next search uses
    // the freshly-created FTS tables/indexes without a restart.
    resetFtsAvailabilityCache();

    return {
        dialect: IS_SQLITE ? "sqlite" : "postgres",
        steps,
        backfilledChunks,
        backfilledNodes,
    };
}
