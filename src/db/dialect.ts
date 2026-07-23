/**
 * Dialect resolver.
 * - SQLite is the DEFAULT for local development (zero-config: just a local file).
 * - PostgreSQL is used for production when a `DATABASE_URL` postgres URL is set.
 * Force either with DATABASE_DIALECT=sqlite|postgres.
 */
export type Dialect = "sqlite" | "postgres";

function resolveDialect(): Dialect {
  const explicit = (process.env.DATABASE_DIALECT ?? "").toLowerCase();
  if (explicit === "sqlite" || explicit === "postgres") return explicit;
  const url = process.env.DATABASE_URL ?? "";
  if (url.startsWith("postgres") || url.startsWith("postgresql")) return "postgres";
  return "sqlite";
}

export const DIALECT: Dialect = resolveDialect();
export const IS_SQLITE = DIALECT === "sqlite";
export const IS_POSTGRES = DIALECT === "postgres";

/** SQLite connection target (local file by default). */
export const SQLITE_URL = process.env.SQLITE_URL ?? "file:./local.db";
