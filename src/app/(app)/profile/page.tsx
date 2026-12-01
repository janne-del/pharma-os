"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, Field, Input, KV, Select, useToast } from "@/components/ui";

export default function ProfilePage() {
  const { t, user, locale, name, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const change = async () => {
    if (f.newPassword !== f.confirm) return toast.error(t("auth.password_mismatch"));
    try { await api("/api/auth/password", { body: { currentPassword: f.currentPassword, newPassword: f.newPassword } }); toast.success(t("auth.password_changed")); setF({ currentPassword: "", newPassword: "", confirm: "" }); } catch (e) { toast.error(errorText(e)); }
  };
  const setLocale = async (l: string) => { await api("/api/auth/preferences", { body: { locale: l } }); window.location.reload(); };
  return (
    <div>
      <PageHeader title={t("nav.profile")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title={t("users.account")} /><CardBody className="space-y-4">
          <KV items={[[t("auth.username"), <span key="u" dir="ltr">@{user.username}</span>], [t("col.name"), user.displayName], [t("col.role"), name({ name: user.roleName, nameAr: user.roleNameAr })], [t("col.email"), user.email], [t("roles.max_discount"), `${user.maxDiscountPercent}%`]]} />
          <Field label={t("common.language")}><Select value={locale} onChange={(e) => setLocale(e.target.value)}><option value="ar">العربية</option><option value="en">English</option></Select></Field>
        </CardBody></Card>
        <Card><CardHeader title={t("auth.change_password")} /><CardBody className="space-y-4">
          <Field label={t("auth.current_password")}><Input type="password" autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
          <Field label={t("auth.new_password")} hint={t("auth.password_policy")}><Input type="password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></Field>
          <Field label={t("auth.confirm_password")}><Input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
          <Button disabled={!f.currentPassword || !f.newPassword} onClick={change}>{t("common.save")}</Button>
        </CardBody></Card>
      </div>
    </div>
  );
}
