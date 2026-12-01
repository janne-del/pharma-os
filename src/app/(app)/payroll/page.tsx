"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Calculator } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, DataTable, Pagination, FilterBar, ExportMenu, Select, StatusBadge, Dialog, Field, Input, Checkbox, Alert, useToast, type Column } from "@/components/ui";

type Row = { id: string; number: string; periodStart: string; periodEnd: string; baseSalary: string; bonuses: string; allowances: string; deductions: string; advances: string; netPay: string; status: string; employee: { fullName: string; code: string; jobTitle: string } };

export default function PayrollPage() {
  const { t, money, date, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/payroll", { sort: { sort: "periodStart", dir: "desc" } });
  const lookups = useApi<{ employees: { id: string; fullName: string }[] }>("/api/lookups");
  const [gen, setGen] = useState(false);
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "employee", header: t("col.employee"), render: (r) => <div><p className="font-medium">{r.employee.fullName}</p><p className="text-xs text-ink-500">{r.employee.jobTitle}</p></div> },
    { key: "periodStart", header: t("payroll.period"), sortable: true, render: (r) => `${date(r.periodStart, true)} – ${date(r.periodEnd, true)}` },
    { key: "base", header: t("col.base_salary"), align: "end", render: (r) => money(r.baseSalary, false) },
    { key: "add", header: t("payroll.additions"), align: "end", render: (r) => <span className="text-emerald-700">+{money(Number(r.bonuses) + Number(r.allowances), false)}</span> },
    { key: "sub", header: t("payroll.subtractions"), align: "end", render: (r) => <span className="text-red-700">-{money(Number(r.deductions) + Number(r.advances), false)}</span> },
    { key: "netPay", header: t("col.net_pay"), align: "end", sortable: true, render: (r) => <span className="font-semibold tabular-nums">{money(r.netPay)}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.payroll")} subtitle={t("payroll.subtitle")} actions={<>
        <ExportMenu url={list.exportUrl} perm="payroll.export" />
        {can("payroll.create") && <Button icon={<Calculator className="h-4 w-4" />} onClick={() => setGen(true)}>{t("payroll.generate")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <Input type="month" value={list.filters.period ?? ""} onChange={(e) => list.setFilter("period", e.target.value)} className="w-auto" aria-label={t("payroll.period")} />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["DRAFT", "PENDING_APPROVAL", "APPROVED", "PAID", "CANCELLED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.employeeId ?? ""} onChange={(e) => list.setFilter("employeeId", e.target.value)} className="w-auto" aria-label={t("col.employee")}>
            <option value="">{t("common.all_employees")}</option>
            {lookups.data?.employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
          </Select>
          {list.data && <span className="ms-auto text-sm text-ink-600">{t("payroll.total_net")}: <b className="tabular-nums">{money(list.data.sum)}</b></span>}
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/payroll/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {gen && <GenerateDialog employees={lookups.data?.employees ?? []} onClose={() => setGen(false)} onDone={() => { setGen(false); list.reload(); }} />}
    </div>
  );
}

function GenerateDialog({ employees, onClose, onDone }: { employees: { id: string; fullName: string }[]; onClose: () => void; onDone: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const [p, setP] = useState({ periodStart: f(first), periodEnd: f(last) });
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const r = await api<{ created: number }>("/api/payroll/generate", { body: { ...p, employeeIds: sel.length ? sel : undefined } }); toast.success(t("payroll.generated", { n: r.created })); onDone(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={t("payroll.generate")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} onClick={go}>{t("payroll.generate")}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("col.period_start")}><Input type="date" value={p.periodStart} onChange={(e) => setP({ ...p, periodStart: e.target.value })} /></Field>
          <Field label={t("col.period_end")}><Input type="date" value={p.periodEnd} onChange={(e) => setP({ ...p, periodEnd: e.target.value })} /></Field>
        </div>
        <Field label={t("payroll.employees_optional")} hint={t("payroll.all_active_hint")}>
          <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-ink-200 p-2">
            {employees.map((e) => <Checkbox key={e.id} label={e.fullName} checked={sel.includes(e.id)} onChange={(x) => setSel(x.target.checked ? [...sel, e.id] : sel.filter((y) => y !== e.id))} />)}
          </div>
        </Field>
        <Alert tone="blue">{t("payroll.generate_note")}</Alert>
      </div>
    </Dialog>
  );
}
