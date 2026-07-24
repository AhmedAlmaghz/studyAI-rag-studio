/**
 * Re-export shim — `src/shared/auth/auth.ts` is now a thin delegate to
 * the `features/auth/domain/session` module. New code should import
 * directly from `@/features/auth/...`; this shim is kept for backwards
 * compatibility during the migration (the middleware still imports
 * `isAuthEnabled` / `verifySessionToken` from `@/lib/auth`).
 */
export {
    isAuthEnabled,
    makeSessionToken,
    verifySessionToken,
    sha256hex,
} from "@/features/auth/domain/session";
