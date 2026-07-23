import { NextResponse, type NextRequest } from "next/server";
import { isAuthEnabled, verifySessionToken } from "@/lib/auth";

/**
 * Admin access gate (Section 9). When ADMIN_PASSWORD is configured, every route
 * except the health probe and the login page requires a valid session cookie.
 * When ADMIN_PASSWORD is unset (local/sandbox), auth is disabled and all routes
 * are reachable — so this never blocks the default bootstrap.
 */
export async function middleware(req: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || !isAuthEnabled()) return NextResponse.next();

  const token = req.cookies.get("studio_auth")?.value;
  if (await verifySessionToken(token, password)) return NextResponse.next();

  // allow the login page itself + the health check
  const path = req.nextUrl.pathname;
  if (path === "/login" || path === "/api/health") return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", path);
  return NextResponse.redirect(url);
}

export const config = {
  // run on everything except static assets
  matcher: ["/((?!_next/static|_next/image|favicon.ico|samples).*)"],
};
