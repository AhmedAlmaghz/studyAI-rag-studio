/**
 * Re-export shim — the login page now lives at
 * `@/features/auth/ui/login-page`. Importing from here keeps the
 * App Router route mounted at `/login` while all real logic lives
 * in the feature module.
 */
export { default } from "@/features/auth/ui/login-page";
export { default as LoginPage } from "@/features/auth/ui/login-page";
