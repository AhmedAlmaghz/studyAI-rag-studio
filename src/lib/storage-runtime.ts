import type { StorageRepository } from "@/lib/storage/types";

/**
 * Runtime storage flags. This is a LEAF module (imports only types) so that
 * storage/index.ts and settings.ts can both read/write flags without creating
 * an import cycle.
 *
 * - activeBackend: the admin's chosen backend ("firestore" default).
 * - repoCache: the live repository singleton (cleared on any config change).
 */
export type BackendChoice = "firestore" | "postgres" | "sqlite";

let _activeBackend: BackendChoice = "firestore";
let _repoCache: StorageRepository | null = null;

export function getActiveBackendFlag(): BackendChoice {
  return _activeBackend;
}
export function setActiveBackendFlag(b: BackendChoice): void {
  _activeBackend = b;
}
export function getCachedRepo(): StorageRepository | null {
  return _repoCache;
}
export function setCachedRepo(r: StorageRepository | null): void {
  _repoCache = r;
}
export function resetRepoCache(): void {
  _repoCache = null;
}
