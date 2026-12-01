"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api, ApiError } from "@/lib/client/api";
import { Button, Drawer, Field, FormGrid, Input, Select, Textarea, Alert, useToast } from "@/components/ui";

export function EmployeeForm({ initial, onClose, onSaved }: { initial?: Record<string, unknown> & { id?: string }; onClose: () => void; onSaved: (e: { id: string }) => void }) {
  const { t, can, name, errorText } = useApp();
  const toast = useToast();
  const lookups = useApi<{ shiftTemplates: { id: string; name: string; nameAr: string | null }[]; branches: { id: string; name: string; nameAr: string | null }[] }>("/api/lookups");
  const keys = ["fullName", "phone", "email", "address", "jobTitle", "hireDate", "status", "baseSalary", "salaryPeriod", "emergencyContact", "notes", "branchId", "defaultShiftId"];
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => {
    const v = initial?.[k];
    if (k === "hireDate") return [k, v ? String(v).slice(0, 10) : new Date().toISOString().slice(0, 10)];
    if (k === "status") return [k, (v as string) ?? "ACTIVE"];
    if (k === "salaryPeriod") return [k, (v as string) ?? "MONTHLY"];
    return [k, v === null || v === undefined ? "" : String(v)];
  })));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const salaryVisible = can("employees.salary_view");
  const salaryEditable = !initial?.id ? can(["payroll.edit", "employees.salary_view"]) : can("payroll.edit");
  const save = async () => {
    setBusy(true);
    setErrs({});
    try {
      const body: Record<string, unknown> = { ...f };
      if (!salaryVisible || !salaryEditable || f.baseSalary === "") { delete body.baseSalary; delete body.salaryPeriod; }
      if (!can("employees.notes")) delete body.notes;
      const e = await api<{ id: string }>(initial?.id ? `/api/employees/${initial.id}` : "/api/employees", { method: initial?.id ? "PATCH" : "POST", body });
      toast.success(t("common.saved"));
      onSaved(e);
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrs(Object.fromEntries(e.fields.map((x) => [x.path, x.message])));
      toast.error(errorText(e));
    } finally { setBusy(false); }
  };
  const inp = (k: string, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, required = false) => <Field label={label} required={required} error={errs[k]}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></Field>;
  return (
    <Drawer open onClose={onClose} width="lg" title={initial?.id ? t("employees.edit") : t("employees.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!f.fullName || !f.jobTitle} onClick={save}>{t("common.save")}</Button></>}>
      <div className="space-y-6">
        <FormGrid>
          {inp("fullName", t("col.name"), {}, true)}{inp("jobTitle", t("col.job_title"), {}, true)}
          {inp("phone", t("col.phone"), { dir: "ltr" })}{inp("email", t("col.email"), { type: "email", dir: "ltr" })}
          {inp("hireDate", t("col.hire_date"), { type: "date" }, true)}
          <Field label={t("col.status")}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Select></Field>
          <Field label={t("employees.default_shift")}><Select value={f.defaultShiftId} onChange={(e) => setF({ ...f, defaultShiftId: e.target.value })}><option value="">—</option>{lookups.data?.shiftTemplates.map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}</Select></Field>
          {(lookups.data?.branches.length ?? 0) > 1 && <Field label={t("common.branch")}><Select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}><option value="">—</option>{lookups.data?.branches.map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}</Select></Field>}
          <Field label={t("col.address")} className="sm:col-span-2"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          {inp("emergencyContact", t("employees.emergency_contact"))}
        </FormGrid>
        {salaryVisible && (
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t("employees.salary")}</h3>
            {!salaryEditable && <Alert tone="blue">{t("employees.salary_locked")}</Alert>}
            <FormGrid>
              <Field label={t("col.base_salary")}><Input type="number" min={0} step="0.01" value={f.baseSalary} onChange={(e) => setF({ ...f, baseSalary: e.target.value })} disabled={!salaryEditable} /></Field>
              <Field label={t("employees.salary_period")}><Select value={f.salaryPeriod} onChange={(e) => setF({ ...f, salaryPeriod: e.target.value })} disabled={!salaryEditable}>{["MONTHLY", "WEEKLY", "DAILY"].map((s) => <option key={s} value={s}>{t(`period.${s}`)}</option>)}</Select></Field>
            </FormGrid>
          </section>
        )}
        {can("employees.notes") && <Field label={t("employees.restricted_notes")} hint={t("employees.notes_hint")}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>}
        <p className="text-xs text-ink-500">{t("employees.privacy_note")}</p>
      </div>
    </Drawer>
  );
}
