"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { loginAction } from "@/app/actions";

function LoginForm() {
    const router = useRouter();
    const params = useSearchParams();
    const next = params.get("next") || "/";
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setError("");
        setLoading(true);
        const res = await loginAction(username, password);
        setLoading(false);
        if (res.ok) router.push(next);
        else setError(res.error ?? "تعذّر الدخول");
    }

    return (
        <form
            onSubmit={submit}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
        >
            <div className="mb-6 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-900 text-xl text-white">
                    ◆
                </span>
                <h1 className="mt-3 text-lg font-bold">استوديو معالجة المناهج</h1>
                <p className="mt-1 text-xs text-slate-500">دخول فريق المحتوى والإدارة فقط</p>
            </div>

            <label className="mb-3 block">
                <span className="mb-1 block text-sm font-medium text-slate-700">اسم المستخدم</span>
                <input
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                />
            </label>
            <label className="mb-4 block">
                <span className="mb-1 block text-sm font-medium text-slate-700">كلمة المرور</span>
                <input
                    type="password"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                />
            </label>

            {error ? (
                <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">⚠ {error}</p>
            ) : null}

            <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
                {loading ? "جارٍ الدخول…" : "تسجيل الدخول"}
            </button>
        </form>
    );
}

export default function LoginPage() {
    return (
        <div className="grid min-h-screen place-items-center bg-slate-100 px-4">
            <Suspense fallback={<div className="text-sm text-slate-400">…</div>}>
                <LoginForm />
            </Suspense>
        </div>
    );
}
