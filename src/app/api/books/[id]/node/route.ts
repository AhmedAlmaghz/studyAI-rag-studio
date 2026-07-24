/**
 * Re-export shim — the node-edit API route handler now lives at
 * `@/features/review/api/books/[id]/node/route`. Importing the
 * handler from here keeps the App Router route mounted at
 * `/api/books/[id]/node` while all real logic lives in the
 * feature module.
 */
export { POST } from "@/features/review/api/books/[id]/node/route";
