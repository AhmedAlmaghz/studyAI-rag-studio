"use client";

import { Card } from "@/shared/ui/ui";

export function LoadingSkeleton() {
    return (
        <div className="space-y-3" aria-busy="true" aria-live="polite">
            {[0, 1, 2, 3].map((i) => (
                <Card key={i} className="animate-pulse">
                    <div className="flex items-center justify-between">
                        <div className="h-4 w-1/3 rounded bg-slate-200" />
                        <div className="flex gap-1.5">
                            <div className="h-4 w-12 rounded-full bg-slate-200" />
                            <div className="h-4 w-12 rounded-full bg-slate-200" />
                        </div>
                    </div>
                    <div className="mt-3 space-y-2">
                        <div className="h-3 w-full rounded bg-slate-100" />
                        <div className="h-3 w-5/6 rounded bg-slate-100" />
                        <div className="h-3 w-4/6 rounded bg-slate-100" />
                    </div>
                </Card>
            ))}
        </div>
    );
}
