"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, Field, Input, Select, Switch, Checkbox, Alert, useToast, Skeleton } from "@/components/ui";
import { UsersTab } from "./users-tab";
import { RolesTab } from "./roles-tab";
import { BackupsTab } from "./backups-tab";
import { BranchesTab } from "./branches-tab";

type FieldDef = [key: string, type: "text" | "number" | "bool" | "select" | "list" | "methods", opts?: string[]];
const SECTIONS: Record<string, FieldDef[]> = {
  general: [["pharmacyName", "text"], ["pharmacyNameAr", "text"], ["address", "text"], ["phone", "text"], ["email", "text"], ["taxNumber", "text"], ["logoUrl", "text"], ["currency", "select", ["EGP"]], ["defaultLanguage", "select", ["ar", "en"]], ["timezone", "select", ["Africa/Cairo"]], ["dateFormat", "select", ["dd/MM/yyyy", "yyyy-MM-dd", "MM/dd/yyyy"]], ["multiBranch", "bool"], ["customersEnabled", "bool"]],
  pos: [["invoicePrefix", "text"], ["receiptFooter", "text"], ["receiptWidthMm", "select", ["80", "58"]], ["paymentMethods", "methods"], ["requireDiscountReason", "bool"], ["requireOpenCashSession", "bool"], ["returnWindowDays", "number"], ["returnsRequireApproval", "bool"], ["allowReturnOfOpened", "bool"], ["barcodeAutoAdd", "bool"]],
  inventory: [["defaultLowStock", "number"], ["expiryWarningDays", "list"], ["nearExpiryAlertDays", "number"], ["blockSaleDaysBeforeExpiry", "number"], ["adjustmentApprovalThresholdQty", "number"], ["increaseRequiresApproval", "bool"]],
  employees: [["graceMinutes", "number"], ["absenceAfterMinutes", "number"], ["lateDeductionEnabled", "bool"], ["lateDeductionPerMinute", "number"], ["payrollRequiresApproval", "bool"], ["poApprovalThreshold", "number"], ["expenseApprovalThreshold", "number"]],
  security: [["passwordMinLength", "number"], ["maxFailedLogins", "number"], ["lockoutMinutes", "number"], ["sessionHours", "number"], ["idleMinutes", "number"]],
  notifications: [["lowStock", "bool"], ["expiry", "bool"], ["approvals", "bool"], ["cashDiscrepancy", "bool"], ["cashDiscrepancyThreshold", "number"], ["supplierPaymentReminderDays", "number"], ["email", "bool"], ["sms", "bool"], ["whatsapp", "bool"]],
};
const TABS = ["general", "pos", "inventory", "employees", "security", "notifications", "users", "roles", "branches", "backups"] as const;
type Tab = (typeof TABS)[number];
const TAB_PERM: Record<Tab, string | string[]> = { general: "settings.view", pos: "settings.view", inventory: "settings.view", employees: "settings.view", security: "settings.view", notifications: "settings.view", users: "users.view", roles: ["roles.view", "roles.manage"], branches: "settings.view", backups: "backups.view" };

export default function SettingsPage() {
  const { t, can } = useApp();
  const sp = useSearchParams();
  const tabs = TABS.filter((x) => can(TAB_PERM[x]));
  const [tab, setTab] = useState<Tab>(() => (tabs.includes(sp.get("tab") as Tab) ? (sp.get("tab") as Tab) : tabs[0]));
  return (
    <div>
      <PageHeader title={t("nav.settings")} subtitle={t("settings.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <Card className="h-fit p-2">
          {tabs.map((x) => <button key={x} onClick={() => setTab(x)} className={clsx("block w-full rounded-lg px-3 py-2 text-start text-sm", tab === x ? "bg-brand-50 font-medium text-brand-800" : "text-ink-700 hover:bg-ink-50")}>{t(`settings.tab_${x}`)}</button>)}
        </Card>
        <div className="min-w-0">
          {tab in SECTIONS && <SectionForm key={tab} section={tab} />}
          {tab === "users" && <UsersTab />}
          {tab === "roles" && <RolesTab />}
          {tab === "branches" && <BranchesTab />}
          {tab === "backups" && <BackupsTab />}
        </div>
      </div>
    </div>
  );
}

function SectionForm({ section }: { section: string }) {
  const { t, can, errorText } = useApp();
  const toast = useToast();
  const { data, reload } = useApi<{ settings: Record<string, Record<string, unknown>>; channels: Record<string, boolean> }>("/api/settings");
  const [v, setV] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setV({ ...data.settings[section] }); }, [data, section]);
  if (!v || !data) return <Skeleton className="h-64" />;
  const editable = can("settings.manage");
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...v };
      for (const [k, type] of SECTIONS[section]) {
        if (type === "number") body[k] = Number(body[k]);
        if (type === "list") body[k] = String(body[k]).split(/[,\s]+/).map(Number).filter((x) => x > 0);
        if (k === "receiptWidthMm") body[k] = Number(body[k]);
      }
      await api(`/api/settings/${section}`, { method: "PUT", body });
      toast.success(t("common.saved"));
      reload();
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Card>
      <CardHeader title={t(`settings.tab_${section}`)} subtitle={t(`settings.desc_${section}`)} actions={editable && <Button loading={busy} onClick={save}>{t("common.save")}</Button>} />
      <CardBody className="space-y-5">
        {section === "notifications" && <Alert tone="blue">{t("settings.channels_note", { email: data.channels.email ? "✓" : "✗", sms: data.channels.sms ? "✓" : "✗", whatsapp: data.channels.whatsapp ? "✓" : "✗" })}</Alert>}
        {section === "employees" && <Alert tone="amber">{t("settings.deduction_note")}</Alert>}
        <div className="grid gap-5 sm:grid-cols-2">
          {SECTIONS[section].map(([k, type, opts]) => {
            const label = t(`setting.${section}.${k}`);
            const hint = t(`settinghint.${section}.${k}`);
            const h = hint.startsWith("settinghint.") ? undefined : hint;
            if (type === "bool") return <div key={k} className="sm:col-span-2"><Switch checked={!!v[k]} onChange={(x) => setV({ ...v, [k]: x })} label={<span>{label}{h && <span className="block text-xs text-ink-500">{h}</span>}</span>} disabled={!editable} /></div>;
            if (type === "select") return <Field key={k} label={label} hint={h}><Select value={String(v[k])} onChange={(e) => setV({ ...v, [k]: e.target.value })} disabled={!editable}>{opts!.map((o) => <option key={o} value={o}>{t(`settingopt.${o}`) === `settingopt.${o}` ? o : t(`settingopt.${o}`)}</option>)}</Select></Field>;
            if (type === "methods") return (
              <Field key={k} label={label} className="sm:col-span-2"><div className="flex flex-wrap gap-4">{["CASH", "CARD", "WALLET", "BANK_TRANSFER", "OTHER"].map((m) => <Checkbox key={m} label={t(`status.${m}`)} disabled={!editable} checked={(v[k] as string[]).includes(m)} onChange={(e) => setV({ ...v, [k]: e.target.checked ? [...(v[k] as string[]), m] : (v[k] as string[]).filter((x) => x !== m) })} />)}</div></Field>
            );
            if (type === "list") return <Field key={k} label={label} hint={h ?? t("settings.list_hint")}><Input value={Array.isArray(v[k]) ? (v[k] as number[]).join(", ") : String(v[k])} onChange={(e) => setV({ ...v, [k]: e.target.value })} disabled={!editable} dir="ltr" /></Field>;
            return <Field key={k} label={label} hint={h}><Input type={type === "number" ? "number" : "text"} min={0} value={String(v[k] ?? "")} onChange={(e) => setV({ ...v, [k]: e.target.value })} disabled={!editable} /></Field>;
          })}
        </div>
      </CardBody>
    </Card>
  );
}
