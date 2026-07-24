import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleSqlite } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client";
import { Pool } from "pg";
import { DIALECT, IS_SQLITE, SQLITE_URL } from "@/shared/db/dialect";
import { ensureSqliteSchema } from "@/shared/db/sqlite-init";

/**
 * Dialect-aware Drizzle client.
 *  - Local development (DIALECT=sqlite): a libsql SQLite file, auto-initialized.
 *  - Production  (DIALECT=postgres):     a PostgreSQL connection pool.
 *
 * The exported `db` is typed as the PostgreSQL client so the storage layer
 * compiles once; at runtime the active dialect's tables (schema.ts) match.
 */

function makePgClient() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL is required for the postgres dialect");
    const globalForDb = globalThis as typeof globalThis & { __arenaPool?: Pool };
    const pool = globalForDb.__arenaPool ?? new Pool({ connectionString: databaseUrl });
    if (process.env.NODE_ENV !== "production") globalForDb.__arenaPool = pool;
    return drizzlePg(pool);
}

async function makeSqliteClient() {
    const client = createClient({ url: SQLITE_URL });
    await ensureSqliteSchema(client); // zero-config local schema bootstrap
    return drizzleSqlite(client);
}

// For sqlite we must await the schema bootstrap before serving any query, so the
// module uses a top-level await (supported by Next.js server ESM).
const rawDb = IS_SQLITE ? await makeSqliteClient() : makePgClient();

export const db = rawDb as ReturnType<typeof makePgClient>;
export { DIALECT };