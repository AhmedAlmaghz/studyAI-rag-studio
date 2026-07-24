/**
 * Auth & Identity — Feature manifest.
 *
 * Owns the studio access gate: the login page, the session-cookie
 * server actions, and the edge-safe primitives the middleware uses
 * to verify incoming requests.
 *
 * Auth is OPT-IN: when `ADMIN_PASSWORD` is unset the studio is open.
 * When set, the middleware redirects every non-public route to
 * `/login?next=…`.
 *
 * Depends on: nothing (edge-safe; no storage).
 */
import type { FeatureManifest } from "@/core/feature-flags/types";
import { AuthService } from "./domain/auth.service";

export const authManifest: FeatureManifest = {
    id: "auth",
    name: "الهوية والدخول",
    description:
        "بوابة دخول فريق المحتوى: صفحة تسجيل الدخول، كوكي الجلسة، والتحقق عند كل طلب عبر middleware. تُفعَّل عند ضبط ADMIN_PASSWORD.",
    defaultState: "enabled",
    routes: ["/login"],
    apiRoutes: [],
    dependsOn: [],
    register: (c) => {
        // Stateless; the service is instantiated directly by the
        // server actions. Registered as a token so a future
        // token-aware caller (e.g. tests) can resolve it.
        c.register("IAuthService" as never, () => new AuthService());
    },
};
