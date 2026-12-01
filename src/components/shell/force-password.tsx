"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Providers, type ShellProps } from "./providers";
import { useApp } from "@/lib/client/app-context";
import { api } from "@/lib/client/api";
import { Button, Field, Input, Alert } from "@/components/ui";

function Form() {
  const { t, errorText } = useApp();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return setErr(t("auth.password_mismatch"));
    setBusy(true);
    setErr(null);
    try {
      await api("/api/auth/password", { body: { currentPassword: f.currentPassword, newPassword: f.newPassword } });
      window.location.href = "/dashboard";
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-ink-200 bg-white p-6 shadow-card">
        <div className="flex items-center gap-2 text-brand-800"><KeyRound className="h-5 w-5" /><h1 className="text-lg font-semibold">{t("auth.change_password_required")}</h1></div>
        <p className="text-sm text-ink-500">{t("auth.change_password_hint")}</p>
        {err && <Alert tone="red">{err}</Alert>}
        <Field label={t("auth.current_password")}><Input type="password" autoComplete="current-password" required value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
        <Field label={t("auth.new_password")} hint={t("auth.password_policy")}><Input type="password" autoComplete="new-password" required value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></Field>
        <Field label={t("auth.confirm_password")}><Input type="password" autoComplete="new-password" required value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
        <Button type="submit" loading={busy} className="w-full">{t("common.save")}</Button>
      </form>
    </div>
  );
}

export function ForceChangePassword(p: ShellProps) {
  return <Providers {...p}><Form /></Providers>;
}
