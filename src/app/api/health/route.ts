import { NextResponse } from "next/server";
import { currentBackend } from "@/lib/storage";
import { aiMode, AI_INFO } from "@/lib/ai";
import { isFirestoreConfigured } from "@/lib/firebase";
import { VECTOR_INDEX_CONFIG } from "@/config/embedding.config";

export const dynamic = "force-dynamic";

/**
 * Health endpoint. Phase 4 adds a `firestore` block:
 *   - `configured`: true when Firebase credentials are resolvable (file,
 *     env, or Application Default Credentials).
 *   - `vectorIndexLikelyExists`: best-effort CONFIGURATION check, not a
 *     runtime probe. The Firestore Admin SDK does not expose a way to
 *     introspect vector index state without extra setup, so we report
 *     whether the recommended config (dimension 1536 + COSINE) matches the
 *     code's own VECTOR_INDEX_CONFIG. Use the gcloud command in
 *     `firestore.vector-indexes.md` to verify the real index state.
 */
export async function GET() {
  const firestoreConfigured = isFirestoreConfigured();
  // "Likely exists" only when (a) Firestore is configured AND (b) our
  // local VECTOR_INDEX_CONFIG matches the production values we'd ship.
  // The dimension check is what guards against a misconfigured index.
  const vectorIndexLikelyExists =
    firestoreConfigured &&
    VECTOR_INDEX_CONFIG.dimension === 1536 &&
    VECTOR_INDEX_CONFIG.distanceMeasure === "COSINE" &&
    VECTOR_INDEX_CONFIG.collectionGroup === "retrievalChunks" &&
    VECTOR_INDEX_CONFIG.field === "embedding";

  return NextResponse.json({
    status: "ok",
    backend: currentBackend(),
    ai: aiMode(),
    embedding: AI_INFO,
    firestore: {
      configured: firestoreConfigured,
      vectorIndexLikelyExists,
    },
    time: new Date().toISOString(),
  });
}
