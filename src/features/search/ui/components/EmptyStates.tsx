"use client";

import { Card } from "@/shared/ui/ui";
import type { HistoryEntry } from "./types";

export function EmptyInitialState({
  history,
  onPickHistory,
}: {
  history: HistoryEntry[];
  onPickHistory: (q: string) => void;
}) {
  return (
    <Card>
      <div className="space-y-3 py-6 text-center text-sm text-slate-500">
        <p className="text-3xl">📚</p>
        <p className="font-semibold text-slate-700">ابدأ الكتابة للبحث الفوري في محتوى الكتب</p>
        <p>يمكنك البحث عن مفاهيم، دروس، تمارين، أو أسئلة كاملة.</p>
        <ul className="mx-auto mt-3 max-w-md space-y-1 text-xs text-slate-400">
          <li>• جرّب: «المعادلات الخطية»، «قانون نيوتن الثاني»، «حركة الكواكب»</li>
          <li>• بدّل بين الوضع النصّي والذكي (الهجين) لمقارنة النتائج</li>
          <li>• استخدم الفلاتر أعلاه لتضييق نطاق البحث حسب الدولة أو الصف أو المادة</li>
        </ul>
        {history.length > 0 ? (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-slate-500">أو أكمل من حيث توقفت:</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {history.map((h) => (
                <button
                  key={`init-${h.ts}-${h.q}`}
                  type="button"
                  onClick={() => onPickHistory(h.q)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-slate-400 hover:bg-slate-50"
                >
                  {h.q}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function EmptyResultsState({
  query,
  onClearFilters,
  hasActiveFilters,
}: {
  query: string;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}) {
  return (
    <Card>
      <div className="space-y-2 py-10 text-center text-sm text-slate-500">
        <p className="text-3xl">🤔</p>
        <p className="font-semibold text-slate-700">لا توجد نتائج لـ «{query}»</p>
        <p>جرّب كلمات مختلفة، أو تحقق من الإملاء، أو أزل بعض الفلاتر.</p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-2 text-xs font-semibold text-slate-700 underline-offset-2 hover:underline"
          >
            إزالة كل الفلاتر
          </button>
        ) : null}
      </div>
    </Card>
  );
}
