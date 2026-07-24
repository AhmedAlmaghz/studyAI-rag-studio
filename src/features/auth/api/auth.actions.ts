/**
 * Auth & Identity — Server actions.
 *
 * The auth surface is exposed as two server actions: `loginAction`
 * (verify credentials, set the session cookie) and `logoutAction`
 * (clear the cookie). Both are re-exported from `src/app/actions.ts`
 * for backwards compatibility.
 */
"use server";

import { AuthService } from "../domain/auth.service";

const service = new AuthService();

export async function loginAction(
    username: string,
    password: string,
): Promise<{ ok: boolean; error?: string }> {
    return service.login(username, password);
}

export async function logoutAction(): Promise<{ ok: boolean }> {
    return service.logout();
}
