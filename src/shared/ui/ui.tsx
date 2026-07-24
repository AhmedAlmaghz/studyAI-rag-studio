import type { ReactNode } from "react";
import { STATUS_LABELS_AR, type BookStatus } from "@/shared/util/domain";

const TONES: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};

export function Badge({
  tone = "slate",
  children,
}: {
  tone?: keyof typeof TONES | string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone] ?? TONES.slate
        }`}
    >
      {children}
    </span>
  );
}

const STATUS_TONE: Record<BookStatus, string> = {
  processing: "blue",
  needs_review: "amber",
  published: "green",
  failed: "red",
  needs_reembedding: "violet",
  draft: "slate",
};

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONE[status as BookStatus] ?? "slate";
  return (
    <Badge tone={tone}>{STATUS_LABELS_AR[status as BookStatus] ?? status}</Badge>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

const STAT_TONE_CLASSES: Record<string, string> = {
  slate: "bg-slate-400",
  blue: "bg-blue-400",
  green: "bg-emerald-400",
  emerald: "bg-emerald-400",
  amber: "bg-amber-400",
  red: "bg-rose-400",
  rose: "bg-rose-400",
  violet: "bg-violet-400",
};

export function StatCard({
  label,
  value,
  hint,
  tone = "slate",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: string;
}) {
  const toneClass = STAT_TONE_CLASSES[tone] ?? STAT_TONE_CLASSES.slate;
  return (
    <Card>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-slate-900">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
      <span className={`mt-3 block h-1 w-10 rounded-full ${toneClass}`} />
    </Card>
  );
}

export function SectionTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-bold text-slate-900">{children}</h2>
      {sub ? <p className="mt-0.5 text-sm text-slate-500">{sub}</p> : null}
    </div>
  );
}