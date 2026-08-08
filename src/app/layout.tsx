import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "استوديو معالجة المناهج",
  description: "أداة إدارية لمعالجة مناهج Markdown وهيكلتها وحفظها جاهزة للإنتاج لنظام RAG هجين.",
};

const NAV = [
  { href: "/", label: "لوحة التحكم", icon: "📊" },
  { href: "/search", label: "البحث المتقدم", icon: "🔍" },
  { href: "/upload", label: "رفع مناهج", icon: "⬆️" },
  { href: "/curriculum", label: "رفع المنهج (Markdown)", icon: "📘" },
  { href: "/question-bank", label: "بنك الأسئلة", icon: "📝" },
  { href: "/books", label: "الكتب والمراقبة", icon: "📚" },
  { href: "/architecture", label: "المعمارية والتسليمات", icon: "🧭" },
  { href: "/settings", label: "الإعدادات والتخزين", icon: "⚙️" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body
        className="min-h-screen bg-slate-50 text-slate-900 antialiased"
        style={{ fontFamily: "'Tajawal','Segoe UI',Tahoma,Arial,sans-serif" }}
      >
        <div className="flex min-h-screen">
          <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-l border-slate-200 bg-white px-4 py-6 md:flex">
            <div className="px-2">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-white">
                  ◆
                </span>
                <div>
                  <p className="text-sm font-bold leading-tight">استوديو المناهج</p>
                  <p className="text-[11px] text-slate-400">RAG Ingestion Studio</p>
                </div>
              </div>
            </div>
            <nav className="mt-8 flex flex-col gap-1">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <span className="text-base">{n.icon}</span>
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="mt-auto rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-500">
              <p className="font-semibold text-slate-700">gemini-embedding-2</p>
              <p>1536 بُعد · RETRIEVAL_DOCUMENT · v1</p>
            </div>
          </aside>
          <main className="min-w-0 flex-1">
            <div className="border-b border-slate-200 bg-white px-6 py-3 md:hidden">
              <span className="font-bold">◆ استوديو معالجة المناهج</span>
            </div>
            <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">{children}</div>
          </main>
        </div>
        <Analytics />
      </body>
    </html>
  );
}
