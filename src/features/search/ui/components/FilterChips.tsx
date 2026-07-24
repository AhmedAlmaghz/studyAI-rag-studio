"use client";

export function FilterChips({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: Array<{ id: string; label: string }>;
    value: string;
    onChange: (v: string) => void;
}) {
    return (
        <div className="flex items-start gap-2">
            <span className="mt-1.5 shrink-0 text-[11px] font-semibold text-slate-500">{label}</span>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                <Chip
                    active={!value}
                    onClick={() => onChange("")}
                    label="الكل"
                />
                {options.map((o) => (
                    <Chip
                        key={o.id}
                        active={value === o.id}
                        onClick={() => onChange(value === o.id ? "" : o.id)}
                        label={o.label}
                    />
                ))}
            </div>
        </div>
    );
}

function Chip({
    active,
    onClick,
    label,
}: {
    active: boolean;
    onClick: () => void;
    label: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs transition ${active
                ? "border-slate-900 bg-slate-900 font-semibold text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-50"
                }`}
        >
            {label}
        </button>
    );
}
