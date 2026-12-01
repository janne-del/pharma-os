"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthFrame, useAuthT, authErrorText } from "@/components/shell/auth-frame";
import type { Locale } from "@/i18n";
import { ApiError, api } from "@/lib/client/api";

export function LoginForm({ locale }: { locale: Locale }) {
  const t = useAuthT(locale);
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ user: { locale: string } }>("/api/auth/login", { body: { username, password } });
      document.cookie = `locale=${r.user.locale}; path=/; max-age=31536000; samesite=lax`;
      const next = params.get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch (e) {
      setErr(e instanceof ApiError ? authErrorText(t, e.code, e.params) : t("errors.server_error"));
      setBusy(false);
    }
  };
  return (
    <AuthFrame locale={locale}>
      <h1 className="text-2xl font-semibold text-ink-950">{t("auth.welcome")}</h1>
      <p className="mt-1 text-sm text-ink-500">{t("auth.login_subtitle")}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{err}</div>}
        <div className="space-y-1.5">
          <label htmlFor="u" className="text-xs font-medium text-ink-700">{t("auth.username")}</label>
          <input id="u" autoComplete="username" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} className="h-11 w-full rounded-lg border border-ink-200 px-3 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="p" className="text-xs font-medium text-ink-700">{t("auth.password")}</label>
            <Link href="/forgot-password" className="text-xs font-medium text-brand-700 hover:underline">{t("auth.forgot")}</Link>
          </div>
          <input id="p" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 w-full rounded-lg border border-ink-200 px-3 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20" />
        </div>
        <button type="submit" disabled={busy} className="h-11 w-full rounded-lg bg-brand-700 text-sm font-semibold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60">{busy ? t("common.loading") : t("auth.login")}</button>
      </form>
    </AuthFrame>
  );
}
