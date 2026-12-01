"use client";
import { useState } from "react";
import Link from "next/link";
import { AuthFrame, useAuthT, authErrorText } from "@/components/shell/auth-frame";
import { ApiError, api } from "@/lib/client/api";
import type { Locale } from "@/i18n";

export function ForgotForm({ locale }: { locale: Locale }) {
  const t = useAuthT(locale);
  const [identifier, setId] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/api/auth/forgot", { body: { identifier } });
      setDone(true);
    } catch (e) {
      setErr(e instanceof ApiError ? authErrorText(t, e.code, e.params) : t("errors.server_error"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame locale={locale}>
      <h1 className="text-2xl font-semibold text-ink-950">{t("auth.forgot_title")}</h1>
      <p className="mt-1 text-sm text-ink-500">{t("auth.forgot_subtitle")}</p>
      {done ? (
        <div className="mt-8 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{t("auth.forgot_done")}</div>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          {err && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{err}</div>}
          <input aria-label={t("auth.username_or_email")} placeholder={t("auth.username_or_email")} required value={identifier} onChange={(e) => setId(e.target.value)} className="h-11 w-full rounded-lg border border-ink-200 px-3 text-sm shadow-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20" />
          <button disabled={busy} className="h-11 w-full rounded-lg bg-brand-700 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{t("auth.send_reset")}</button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-block text-sm font-medium text-brand-700 hover:underline">{t("auth.back_to_login")}</Link>
    </AuthFrame>
  );
}
