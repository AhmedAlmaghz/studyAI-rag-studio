"use client";

import type { SearchMode } from "./types";

export function ModeToggle({
    value,
    onChange,
}: {
    value: SearchMode;
    onChange: (m: SearchMode) => void;
}) {
    // Mobile (<640px): dropdown. Desktop (≥640px): segmented control.
    return (
        <>
            <div className="hidden sm:flex overflow-hidden rounded-lg border border-slate-200">
                <ModeButton active={value === "keyword"} onClick={() => onChange("keyword")}>
                    ⌨️ كلمات مفتاحية
                </ModeButton>
                <ModeButton active={value === "hybrid"} onChange={onChange} value="hybrid">
                    ✨ ذكي
                </ModeButton>
                <ModeButton active={value === "semantic"} onClick={() => onChange("semantic")}>
                    🧠 دلالي
                </ModeButton>
            </div>
            <label className="block sm:hidden">
                <span className="sr-only">وضع البحث</span>
                <select
                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                    value={value}
                    onChange={(e) => onChange(e.target.value as SearchMode)}
                >
                    <option value="keyword">⌨️ كلمات مفتاحية</option>
                    <option value="hybrid">✨ ذكي (افتراضي)</option>
                    <option value="semantic">🧠 دلالي</option>
                </select>
            </label>
        </>
    );

    function ModeButton({
        active,
        onClick,
        onChange,
        value,
        children,
    }: {
        active: boolean;
        onClick?: () => void;
        onChange?: (m: SearchMode) => void;
        value?: SearchMode;
        children: React.ReactNode;
    }) {
        return (
            <button
                type="button"
                onClick={onClick ?? (onChange && value ? () => onChange(value) : undefined)}
                className={`relative px-3 py-1.5 text-xs font-semibold transition ${active ? "bg-slate-900 text-white" : "bg-white text-slate-500 hover:bg-slate-50"
                    }`}
            >
                {children}
                {value === "hybrid" ? (
                    <span
                        className={`ms-1.5 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold ${active ? "bg-amber-300 text-amber-900" : "bg-amber-100 text-amber-800"
                            }`}
                    >
                        افتراضي
                    </span>
                ) : null}
            </button>
        );
    }
}
