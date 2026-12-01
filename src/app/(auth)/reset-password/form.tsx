"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthFrame, useAuthT, authErrorText } from "@/components/shell/auth-frame";
import { ApiError, api } from "@/lib/client/api";
import type { Locale } from "@/i18n";

export function ResetForm({ locale }: { locale: Locale }) {
  const t = useAuthT(locale);
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setErr(t("auth.password_mismatch"));
    try {
      await api("/api/auth/reset", { body: { token, password: pw } });
      setDone(true);
    } catch (e) {
      setErr(e instanceof ApiError ? authErrorText(t, e.code, e.params) : t("errors.server_error"));
    }
  };
  const cls = "h-11 w-full rounded-lg border border-ink-200 px-3 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20";
  return (
    <AuthFrame locale={locale}>
      <h1 className="text-2xl font-semibold text-ink-950">{t("auth.reset_title")}</h1>
      {done ? (
        <div className="mt-8 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{t("auth.reset_done")}</div>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{err}</div>}
          <input type="password" aria-label={t("auth.new_password")} placeholder={t("auth.new_password")} required value={pw} onChange={(e) => setPw(e.target.value)} className={cls} />
          <input type="password" aria-label={t("auth.confirm_password")} placeholder={t("auth.confirm_password")} required value={pw2} onChange={(e) => setPw2(e.target.value)} className={cls} />
          <p className="text-xs text-ink-500">{t("auth.password_policy")}</p>
          <button className="h-11 w-full rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800">{t("common.save")}</button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-block text-sm font-medium text-brand-700 hover:underline">{t("auth.back_to_login")}</Link>
    </AuthFrame>
  );
}
