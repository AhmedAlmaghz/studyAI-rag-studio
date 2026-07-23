"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import {
  processUpload,
  publishBook,
  updateNode,
  reembedPending,
  deleteBook,
  checkBookExists,
  type ProcessResult,
} from "@/lib/service";
import { isAuthEnabled, makeSessionToken } from "@/lib/auth";
import type { ContentNode } from "@/lib/schemas";

const SESSION_COOKIE = "studio_auth";

export async function loginAction(
  username: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (!configuredPassword || !isAuthEnabled()) {
    return { ok: true }; // auth disabled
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

export async function logoutAction(): Promise<{ ok: boolean }> {
  (await cookies()).delete(SESSION_COOKIE);
  return { ok: true };
}

export async function checkBookExistsAction(input: {
  countryId: string;
  gradeId: string;
  subjectId: string;
  title: string;
}): Promise<{ exists: boolean; version: number; bookId: string | null }> {
  return checkBookExists(input);
}

export async function submitUpload(
  formData: FormData,
): Promise<ProcessResult | { ok: false; error: string; stack?: string[] }> {
  try {
    const countryId = String(formData.get("countryId") ?? "");
    const gradeId = String(formData.get("gradeId") ?? "");
    const subjectId = String(formData.get("subjectId") ?? "");
    const title = String(formData.get("title") ?? "").trim();
    const mode = (String(formData.get("mode") ?? "bump") === "incremental" ? "incremental" : "bump") as
      | "bump"
      | "incremental";

    const rawFiles = formData.getAll("files");
    const files = await Promise.all(
      rawFiles
        .filter((f): f is File => typeof f === "object" && "text" in f && (f as File).size > 0)
        .map(async (f) => ({ fileName: f.name, content: await f.text() })),
    );

    if (!countryId || !gradeId || !subjectId || !title) {
      return { ok: false, error: "بيانات الكتاب غير مكتملة (الدولة/الصف/المادة/العنوان مطلوبة)" };
    }
    if (!files.length) {
      return { ok: false, error: "لم يتم رفع أي ملف Markdown" };
    }

    const result = await processUpload({ countryId, gradeId, subjectId, title, files, mode });
    revalidatePath("/");
    revalidatePath("/books");
    revalidatePath(`/books/${result.bookId}`);
    return result;
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      stack: e instanceof Error ? e.stack?.split("\n").slice(0, 10) : undefined,
    };
  }
}

export async function publishBookAction(bookId: string): Promise<{ ok: boolean; reason?: string }> {
  const res = await publishBook(bookId);
  revalidatePath("/books");
  revalidatePath(`/books/${bookId}`);
  return res;
}

export async function updateNodeAction(
  bookId: string,
  nodeId: string,
  patch: Partial<ContentNode>,
): Promise<{ ok: boolean }> {
  await updateNode(bookId, nodeId, patch);
  revalidatePath(`/books/${bookId}`);
  return { ok: true };
}

export async function reembedPendingAction(
  bookId: string,
): Promise<{ processed: number; chunkIds: string[] }> {
  const res = await reembedPending(bookId);
  revalidatePath(`/books/${bookId}`);
  return res;
}

export async function deleteBookAction(bookId: string): Promise<{ ok: boolean }> {
  await deleteBook(bookId);
  revalidatePath("/");
  revalidatePath("/books");
  return { ok: true };
}
