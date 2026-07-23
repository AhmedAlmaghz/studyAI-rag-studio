import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import {
  getActiveBackendFlag,
  setActiveBackendFlag,
  resetRepoCache,
  type BackendChoice,
} from "@/lib/storage-runtime";
import {
  setRuntimeServiceAccount,
  resolveServiceAccount,
  readServiceAccountFile,
  writeServiceAccountFile,
  hasServiceAccountFile,
  type ServiceAccount,
} from "@/lib/firebase";
import { setRuntimeGeminiKey, setRuntimeLlmModel } from "@/lib/ai-config";

/**
 * Admin settings. Persisted in the SQL DB (app_settings), independent of the
 * active storage backend. Loaded once at boot into the runtime flags, and
 * re-applied whenever the Settings UI saves a change.
 *
 * Keys:
 *  - active_backend    : "firestore" (default) | "postgres" | "sqlite"
 *  - firebase_sa_json  : the full service-account JSON (from the Firebase console)
 */

const KEY_BACKEND = "active_backend";
const KEY_FIREBASE_SA = "firebase_sa_json";
const KEY_GEMINI_KEY = "gemini_api_key";
const KEY_GEMINI_LLM = "gemini_llm_model";

async function loadAll(): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  try {
    const rows = await db.select().from(appSettings);
    for (const r of rows) m.set(r.key, r.value);
  } catch {
    /* DB not ready yet during very first boot — defaults apply */
  }
  return m;
}

export function getActiveBackend(): BackendChoice {
  return getActiveBackendFlag();
}

export function getFirebaseSaJson(): string | null {
  return _cache.get(KEY_FIREBASE_SA) || null;
}

export function getResolvedServiceAccount(): ServiceAccount | null {
  return resolveServiceAccount();
}

let _cache = new Map<string, string>();

async function upsert(key: string, value: string): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Apply the in-memory cache to the runtime flags + Firebase client + repo cache.
 *  Resolution: Settings UI JSON → downloaded JSON file → env. */
function applyToRuntime(): void {
  const backend = (_cache.get(KEY_BACKEND) as BackendChoice) || "firestore";
  setActiveBackendFlag(backend);

  // Source 1: JSON saved from the Settings UI.
  let sa: ServiceAccount | null = null;
  const saJson = _cache.get(KEY_FIREBASE_SA);
  if (saJson) {
    const parsed = normalizeSaJson(saJson);
    if (parsed) sa = parsed;
  }
  // If nothing in the UI, the downloaded file / env are picked up automatically
  // by resolveServiceAccount(); but we still set runtime to null so it falls through.
  setRuntimeServiceAccount(sa);

  // Apply the Gemini API key (runtime → env) so AI works live when configured.
  setRuntimeGeminiKey(_cache.get(KEY_GEMINI_KEY) || null);
  setRuntimeLlmModel(_cache.get(KEY_GEMINI_LLM) || null);

  resetRepoCache();
}

/** Accept the raw downloaded JSON (project_id/client_email/private_key) or the
 *  stored normalized shape. */
function normalizeSaJson(json: string): ServiceAccount | null {
  try {
    const p = JSON.parse(json) as {
      project_id?: string;
      projectId?: string;
      client_email?: string;
      clientEmail?: string;
      private_key?: string;
      privateKey?: string;
    };
    const projectId = p.project_id ?? p.projectId;
    const clientEmail = p.client_email ?? p.clientEmail;
    const privateKey = p.private_key ?? p.privateKey;
    if (!projectId || !clientEmail || !privateKey) return null;
    return { projectId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") };
  } catch {
    return null;
  }
}

/** Load settings from DB on first boot and apply them (top-level await). */
let _booted = false;
async function boot(): Promise<void> {
  _cache = await loadAll();
  applyToRuntime();
  _booted = true;
}
await boot();
export const settingsReady = _booted;

export interface SaveSettingsInput {
  activeBackend?: BackendChoice;
  firebaseSaJson?: string | null;
  geminiApiKey?: string | null;
  geminiLlmModel?: string | null;
}

export async function saveSettings(input: SaveSettingsInput): Promise<void> {
  if (input.activeBackend) {
    await upsert(KEY_BACKEND, input.activeBackend);
    _cache.set(KEY_BACKEND, input.activeBackend);
  }
  if (input.firebaseSaJson !== undefined) {
    const val = input.firebaseSaJson?.trim() ?? "";
    await upsert(KEY_FIREBASE_SA, val);
    _cache.set(KEY_FIREBASE_SA, val);
    // Persist the downloaded JSON to a file too, so it is read from the file on
    // every boot ("read env/config from the downloaded Firebase JSON file").
    if (val) writeServiceAccountFile(val);
  }
  if (input.geminiApiKey !== undefined) {
    const val = input.geminiApiKey?.trim() ?? "";
    await upsert(KEY_GEMINI_KEY, val);
    _cache.set(KEY_GEMINI_KEY, val);
  }
  if (input.geminiLlmModel !== undefined) {
    const val = input.geminiLlmModel?.trim() ?? "";
    await upsert(KEY_GEMINI_LLM, val);
    _cache.set(KEY_GEMINI_LLM, val);
  }
  // reload fully to be safe, then apply
  _cache = await loadAll();
  applyToRuntime();
}

export function getGeminiKeyMasked(): { set: boolean; preview: string | null } {
  const k = _cache.get(KEY_GEMINI_KEY) || process.env.GEMINI_API_KEY || "";
  if (!k) return { set: false, preview: null };
  return { set: true, preview: `${k.slice(0, 6)}••••${k.slice(-4)}` };
}

export async function describeSettings() {
  return {
    activeBackend: getActiveBackendFlag(),
    firebaseConfigured: resolveServiceAccount() !== null,
    hasSettingsJson: !!getFirebaseSaJson(),
    hasFile: hasServiceAccountFile(),
    fileProjectId: readServiceAccountFile()?.projectId ?? null,
    hasEnvFirebase: !!process.env.FIREBASE_SERVICE_ACCOUNT_JSON || !!(
      process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY
    ),
  };
}
