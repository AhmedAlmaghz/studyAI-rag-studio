/**
 * Auth — Edge-safe session helpers.
 *
 * Pure Web-Crypto primitives, with no Node-only dependencies. The same
 * code runs in `middleware.ts` (edge runtime) and in the auth server
 * actions (node runtime), so we keep this file side-effect free.
 *
 * Auth is OPT-IN: when `ADMIN_PASSWORD` is unset the studio is open
 * (useful for local/sandbox). When set, every route except the health
 * probe and the login page is gated to authorized content-team members.
 */

/** Whether the studio requires a login. */
export function isAuthEnabled(): boolean {
    return !!process.env.ADMIN_PASSWORD;
}

/** SHA-256 hex digest of a string, using the global Web Crypto API. */
export async function sha256hex(input: string): Promise<string> {
    const data = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

/** Build the opaque session token the cookie will store. */
export async function makeSessionToken(password: string): Promise<string> {
    return sha256hex(`studio-session::${password}`);
}

/**
 * Constant-time compare a cookie value with the expected token. Returns
 * `false` for any shape mismatch (undefined, length mismatch, …).
 */
export async function verifySessionToken(
    token: string | undefined,
    password: string,
): Promise<boolean> {
    if (!token) return false;
    const expected = await makeSessionToken(password);
    if (token.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
        diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    return diff === 0;
}
