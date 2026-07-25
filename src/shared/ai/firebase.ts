import { initializeApp, getApps, cert, applicationDefault, deleteApp } from "firebase-admin/app";
import { getFirestore, initializeFirestore, type Firestore } from "firebase-admin/firestore";
// The two imports below are deliberately suppressed with @ts-ignore so the
// Turbopack Node File Tracer does NOT follow the dynamic
// `writeFileSync(resolve(process.cwd(), ...))` call in writeServiceAccountFile
// and try to bundle firebase-service-account.json. The file is a runtime
// configuration artifact (downloaded from the Firebase console) and must
// never be picked up by the build's static analysis.
// @ts-ignore -- turbopack-ignore
import { readFileSync, writeFileSync, existsSync } from "node:fs";
// @ts-ignore -- turbopack-ignore
import { resolve } from "node:path";

/**
 * Server-only Firebase Admin initialization. Credentials can come from TWO
 * sources (checked in order):
 *   1) Runtime (set from the Settings UI) — stored in app_settings, loaded once.
 *   2) Environment variables (FIREBASE_* / GOOGLE_APPLICATION_CREDENTIALS).
 *
 * If none are present, Firestore is unavailable and the app uses the SQL
 * backend. setRuntimeServiceAccount() lets the Settings UI reconfigure Firebase
 * at runtime (deleting any existing app to allow re-init with new creds).
 */
export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

/** Path to the Firebase service-account JSON downloaded from the Firebase
 *  console. This file IS the configuration source — drop the downloaded key
 *  here (or set FIREBASE_SERVICE_ACCOUNT_FILE) and the app reads everything
 *  (project_id / client_email / private_key) from it automatically. */
export const FIREBASE_ACCOUNT_FILE =
  process.env.FIREBASE_SERVICE_ACCOUNT_FILE ||
  resolve(process.cwd(), "firebase-service-account.json");

/** Normalize a raw JSON object (either the downloaded shape or our stored one)
 *  into a clean ServiceAccount, fixing escaped newlines in the private key. */
function normalizeSa(raw: {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
}): ServiceAccount | null {
  const projectId = raw.project_id ?? raw.projectId;
  const clientEmail = raw.client_email ?? raw.clientEmail;
  const privateKeyRaw = raw.private_key ?? raw.privateKey;
  if (!projectId || !clientEmail || !privateKeyRaw) return null;
  return { projectId, clientEmail, privateKey: privateKeyRaw.replace(/\\n/g, "\n") };
}

let _runtimeSA: ServiceAccount | null = null;
let _db: Firestore | null = null;

function envSA(): ServiceAccount | null {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      return normalizeSa(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
    } catch {
      return null;
    }
  }
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    };
  }
  return null;
}

/** Read the downloaded Firebase service-account JSON file from disk. */
export function readServiceAccountFile(): ServiceAccount | null {
  try {
    if (!existsSync(FIREBASE_ACCOUNT_FILE)) return null;
    const raw = JSON.parse(readFileSync(FIREBASE_ACCOUNT_FILE, "utf8"));
    return normalizeSa(raw);
  } catch {
    return null;
  }
}

/** Has the JSON file been placed/downloaded into the project? */
export function hasServiceAccountFile(): boolean {
  return existsSync(FIREBASE_ACCOUNT_FILE);
}

/** Persist the downloaded JSON to the file so the app reads it on every boot. */
export function writeServiceAccountFile(json: string): boolean {
  try {
    writeFileSync(FIREBASE_ACCOUNT_FILE, json, "utf8");
    return true;
  } catch {
    return false; // read-only filesystem in some deployments — settings table still holds it
  }
}

/** Resolution order: runtime (from Settings UI) → downloaded JSON file → env. */
export function resolveServiceAccount(): ServiceAccount | null {
  return _runtimeSA ?? readServiceAccountFile() ?? envSA();
}

export function setRuntimeServiceAccount(sa: ServiceAccount | null): void {
  _runtimeSA = sa;
  _db = null;
  // Force re-initialization: an Admin app can't be reconfigured, so delete it.
  for (const app of getApps()) {
    try {
      void deleteApp(app);
    } catch {
      /* ignore */
    }
  }
}

export function hasApplicationDefaultCredentials(): boolean {
  return !!process.env.GOOGLE_APPLICATION_CREDENTIALS;
}

export function isFirestoreConfigured(): boolean {
  return resolveServiceAccount() !== null || hasApplicationDefaultCredentials();
}

/**
 * Firestore client settings applied at construction via `initializeFirestore`.
 *
 * `preferRest` forces HTTP/1.1 REST transport instead of gRPC. This eliminates
 * the gRPC 60-second DEADLINE_EXCEEDED errors that large batched saves (hundreds
 * of 1536-dim vector writes) reliably hit — the gRPC deadline is not directly
 * tunable per-call, and REST avoids the whole class of gRPC deadline errors.
 * REST supports every operation this app uses (get / set / batch.commit /
 * findNearest vector search); the only gRPC-only op is onSnapshot() listeners,
 * which this server-side admin tool never calls. REST also skips gRPC channel
 * warmup, cutting the first-request latency seen in the original error.
 *
 * `ignoreUndefinedProperties` makes object-spread writes (e.g. `{ ...node }`)
 * resilient to optional `undefined` fields, so a single undefined property
 * can no longer abort an entire multi-phase save.
 */
const FIRESTORE_SETTINGS = {
  preferRest: true,
  ignoreUndefinedProperties: true,
} as const;

function buildApp(): void {
  const sa = resolveServiceAccount();
  const app = sa
    ? initializeApp({ credential: cert(sa) })
    : hasApplicationDefaultCredentials()
      ? initializeApp({ credential: applicationDefault() })
      : undefined;
  if (app) {
    initializeFirestore(app, FIRESTORE_SETTINGS);
  }
}

export function getFirebaseDb(): Firestore | null {
  if (!isFirestoreConfigured()) return null;
  if (!_db) {
    if (getApps().length === 0) buildApp();
    _db = getFirestore();
  }
  return _db;
}

/** Lightweight reachability check used by the Settings "test connection" action. */
export async function testFirebaseConnection(): Promise<{
  ok: boolean;
  error?: string;
  projectId?: string;
}> {
  try {
    if (!isFirestoreConfigured()) return { ok: false, error: "لا توجد بيانات اعتماد" };
    const d = getFirebaseDb();
    if (!d) return { ok: false, error: "تعذّر تهيئة Firestore" };
    await d.collection("books").limit(1).get();
    const sa = resolveServiceAccount();
    return { ok: true, projectId: sa?.projectId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export type { Firestore };
