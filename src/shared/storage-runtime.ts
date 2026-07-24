import type { StorageRepository } from "@/shared/storage/types";

export type BackendChoice = "firestore" | "postgres" | "sqlite";

let activeBackend: BackendChoice = "firestore";
let repositoryCache: StorageRepository | null = null;

export function getActiveBackendFlag(): BackendChoice {
    return activeBackend;
}

export function setActiveBackendFlag(backend: BackendChoice): void {
    activeBackend = backend;
}

export function getCachedRepo(): StorageRepository | null {
    return repositoryCache;
}

export function setCachedRepo(repository: StorageRepository | null): void {
    repositoryCache = repository;
}

export function resetRepoCache(): void {
    repositoryCache = null;
}
