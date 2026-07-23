/**
 * Lightweight, edge-safe session helpers. Uses the Web Crypto API
 * (globalThis.crypto.subtle) so the SAME code runs in middleware (edge) and in
 * server actions (node). Auth is OPT-IN: when ADMIN_PASSWORD is unset the whole
 * studio is open (useful for local/sandbox), and when set every route except
 * the health check and login is gated to authorized content-team members.
 */

export function isAuthEnabled(): boolean {
  return !!process.env.ADMIN_PASSWORD;
}

export async function sha256hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function makeSessionToken(password: string): Promise<string> {
  return sha256hex(`studio-session::${password}`);
}

export async function verifySessionToken(token: string | undefined, password: string): Promise<boolean> {
  if (!token) return false;
  const expected = await makeSessionToken(password);
  // constant-time-ish comparison
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
