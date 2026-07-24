/**
 * Auth & Identity — Domain service.
 *
 * Glue between the edge-safe session helpers and the Next.js
 * `cookies()` API. The service is instantiated directly by the auth
 * server actions (no DI required for a stateless cookie write).
 */
import { cookies } from "next/headers";
import { isAuthEnabled, makeSessionToken } from "./session";
import { SESSION_COOKIE, type LoginResult, type LogoutResult } from "../core/types";
import type { IAuthService } from "../core/auth.interface";

/** Re-export the edge-safe primitives so consumers don't need to know
 *  about the internal `domain/session` module. */
export { isAuthEnabled, makeSessionToken, verifySessionToken, sha256hex } from "./session";

export class AuthService implements IAuthService {
    isAuthEnabled(): boolean {
        return isAuthEnabled();
    }

    async verifySessionToken(token: string | undefined, password: string): Promise<boolean> {
        const { verifySessionToken } = await import("./session");
        return verifySessionToken(token, password);
    }

    async login(username: string, password: string): Promise<LoginResult> {
        const configuredPassword = process.env.ADMIN_PASSWORD;
        if (!configuredPassword || !isAuthEnabled()) {
            return { ok: true }; // auth disabled — anyone passes
        }
        const configuredUser = process.env.ADMIN_USERNAME ?? "admin";
        if (username.trim() === configuredUser && password === configuredPassword) {
            const token = await makeSessionToken(configuredPassword);
            (await cookies()).set(SESSION_COOKIE, token, {
                httpOnly: true,
                sameSite: "lax",
                path: "/",
                maxAge: 60 * 60 * 24 * 7,
            });
            return { ok: true };
        }
        return { ok: false, error: "بيانات الدخول غير صحيحة" };
    }

    async logout(): Promise<LogoutResult> {
        (await cookies()).delete(SESSION_COOKIE);
        return { ok: true };
    }
}
