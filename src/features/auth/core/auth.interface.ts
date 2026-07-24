/**
 * Auth & Identity — Public service contract.
 *
 * The implementation is split:
 *   - Edge-safe primitives (`isAuthEnabled`, `makeSessionToken`,
 *     `verifySessionToken`, `sha256hex`) live in `domain/session.ts`
 *     so they can be reused by middleware and the Node server actions
 *     without bundling the heavier `cookies()` / `next/cache` APIs.
 *   - The `AuthService` class wraps them with the cookie I/O that the
 *     server actions need (`login` / `logout`).
 */
import type { LoginResult, LogoutResult } from "./types";

export interface IAuthService {
    /** Verify (username, password) against env and set the session cookie. */
    login(username: string, password: string): Promise<LoginResult>;

    /** Clear the session cookie. */
    logout(): Promise<LogoutResult>;

    /** Verify a session token (used by middleware). */
    verifySessionToken(token: string | undefined, password: string): Promise<boolean>;

    /** Whether auth is opted-in via the `ADMIN_PASSWORD` env. */
    isAuthEnabled(): boolean;
}
