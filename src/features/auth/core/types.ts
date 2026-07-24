/**
 * Auth & Identity — Core types.
 *
 * `LoginResult` and `LogoutResult` are the canonical return shapes for
 * the auth server actions; the legacy `actions.ts` re-exports them.
 */
export interface LoginResult {
    ok: boolean;
    error?: string;
}

export interface LogoutResult {
    ok: boolean;
}

/** The single cookie used to keep the studio session. */
export const SESSION_COOKIE = "studio_auth";
