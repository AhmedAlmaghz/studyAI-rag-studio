/**
 * Runtime schema resolver. Exports the SAME table names from the active dialect
 * (SQLite for local dev, PostgreSQL for production). Consumers see the
 * PostgreSQL types so the whole app (storage/postgres.ts etc.) compiles once,
 * while at runtime the tables match whichever Drizzle client is live.
 */
import { DIALECT } from "@/shared/db/dialect";
import * as pg from "@/shared/db/schema.pg";
import * as sqlite from "@/shared/db/schema.sqlite";

const active = DIALECT === "sqlite" ? sqlite : pg;

export type { ProcessingJob } from "@/shared/db/schema.pg";

export const books = active.books as unknown as typeof pg.books;
export const bookVersions = active.bookVersions as unknown as typeof pg.bookVersions;
export const nodes = active.nodes as unknown as typeof pg.nodes;
export const chunks = active.chunks as unknown as typeof pg.chunks;
export const stageResults = active.stageResults as unknown as typeof pg.stageResults;
export const auditLogs = active.auditLogs as unknown as typeof pg.auditLogs;
export const processingJobs = active.processingJobs as unknown as typeof pg.processingJobs;
export const referenceQuestions =
  active.referenceQuestions as unknown as typeof pg.referenceQuestions;
export const appSettings = active.appSettings as unknown as typeof pg.appSettings;
export const questionBankSubjects =
  active.questionBankSubjects as unknown as typeof pg.questionBankSubjects;
export const questionBankSections =
  active.questionBankSections as unknown as typeof pg.questionBankSections;
export const questionBankQuestions =
  active.questionBankQuestions as unknown as typeof pg.questionBankQuestions;