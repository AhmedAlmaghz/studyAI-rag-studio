/**
 * Re-export shim — the publish API route handler now lives at
 * `@/features/review/api/books/[id]/publish/route`. Importing the
 * handler from here keeps the App Router route mounted at
 * `/api/books/[id]/publish` while all real logic lives in the
 * feature module.
 */
export { POST } from "@/features/review/api/books/[id]/publish/route";
