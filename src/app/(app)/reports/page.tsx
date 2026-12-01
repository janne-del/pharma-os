"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { BarChart3 } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { qs } from "@/lib/client/api";
import { Card, CardHeader, PageHeader, FilterBar, Select, ExportMenu, DateRangeFilter, presetRange, EmptyState, ErrorState, type Range } from "@/components/ui";
import { ReportTable, type ReportData } from "@/components/report-table";

type Cat = { key: string; perm: string; group: string }[];
const FILTERS: Record<string, string[]> = {
  sales_daily: ["employeeId"], sales_by_employee: [], sales_by_medicine: ["categoryId", "medicineId", "employeeId"], sales_by_payment: ["method", "employeeId"], sales_by_hour: ["employeeId"],
  profit_by_medicine: ["categoryId"], inventory_current: ["categoryId"], inventory_valuation: ["categoryId"], stock_movements: ["status", "employeeId"], batch_inventory: ["status"],
  purchases_by_supplier: ["supplierId"], purchases_by_period: ["supplierId"], purchase_prices: ["supplierId"], po_history: ["supplierId", "status"], supplier_balances: ["supplierId"], supplier_payments: ["supplierId"],
  attendance: ["employeeId"], employee_activity: ["employeeId"], shift_history: ["employeeId"], expenses: ["status", "categoryId"],
};
const NO_RANGE = new Set(["inventory_current", "inventory_valuation", "inventory_low_stock", "inventory_out_of_stock", "batch_inventory", "expired", "reconciliation", "pending_orders", "supplier_balances"]);
const STATUS_OPTS: Record<string, string[]> = { stock_movements: ["PURCHASE_RECEIPT", "SALE", "SALE_VOID", "RETURN", "ADJUSTMENT", "DAMAGE", "EXPIRY_REMOVAL", "CORRECTION", "SUPPLIER_RETURN"], batch_inventory: ["ACTIVE", "QUARANTINED", "DAMAGED", "RECALLED", "EXPIRED"], po_history: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"], expenses: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "PAID", "REJECTED"] };

export default function ReportsPage() {
  const { t, name } = useApp();
  const sp = useSearchParams();
  const cat = useApi<Cat>("/api/reports");
  const lookups = useApi<{ users: { id: string; displayName: string }[]; employees: { id: string; fullName: string }[]; suppliers: { id: string; name: string }[]; categories: { id: string; name: string; nameAr: string }[] }>("/api/lookups");
  const [key, setKey] = useState<string>(sp.get("r") ?? "sales_daily");
  const [range, setRange] = useState<Range>(presetRange("30d"));
  const [f, setF] = useState<Record<string, string>>({});
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    (cat.data ?? []).forEach((r) => g.set(r.group, [...(g.get(r.group) ?? []), r.key]));
    return [...g];
  }, [cat.data]);
  const allowed = (cat.data ?? []).some((r) => r.key === key);
  const params = { ...(NO_RANGE.has(key) ? {} : { from: range.from, to: range.to }), ...f };
  const url = allowed ? `/api/reports/${key}${qs(params)}` : null;
  const rep = useApi<ReportData>(url);
  const filters = FILTERS[key] ?? [];
  const userFilter = ["sales_daily", "sales_by_medicine", "sales_by_payment", "sales_by_hour", "stock_movements", "employee_activity"].includes(key);
  return (
    <div>
      <PageHeader title={t("nav.reports")} subtitle={t("reports.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit p-2">
          {groups.map(([g, keys]) => (
            <div key={g} className="mb-2">
              <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-400">{t(`reportgroup.${g}`)}</p>
              {keys.map((k) => <button key={k} onClick={() => { setKey(k); setF({}); }} className={clsx("block w-full rounded-lg px-2.5 py-1.5 text-start text-sm", k === key ? "bg-brand-50 font-medium text-brand-800" : "text-ink-700 hover:bg-ink-50")}>{t(`report.${k}`)}</button>)}
            </div>
          ))}
        </Card>
        <Card className="min-w-0">
          <CardHeader title={t(`report.${key}`)} subtitle={t(`reportdesc.${key}`)} actions={url && <ExportMenu url={url} perm="reports.export" printHref={`/print/report/${key}${qs(params)}`} />} />
          {!allowed && cat.data ? <EmptyState icon={<BarChart3 className="h-5 w-5" />} title={t("errors.forbidden")} /> : (
            <>
              <FilterBar>
                {!NO_RANGE.has(key) && <DateRangeFilter value={range} onChange={setRange} presets={["today", "7d", "30d", "this_month", "last_month", "90d", "this_year"]} />}
                {filters.includes("employeeId") && (
                  <Select value={f.employeeId ?? ""} onChange={(e) => setF({ ...f, employeeId: e.target.value })} className="w-auto" aria-label={t("col.employee")}>
                    <option value="">{userFilter ? t("common.all_users") : t("common.all_employees")}</option>
                    {userFilter ? lookups.data?.users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>) : lookups.data?.employees.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
                  </Select>
                )}
                {filters.includes("supplierId") && <Select value={f.supplierId ?? ""} onChange={(e) => setF({ ...f, supplierId: e.target.value })} className="w-auto" aria-label={t("col.supplier")}><option value="">{t("common.all_suppliers")}</option>{lookups.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
                {filters.includes("categoryId") && <Select value={f.categoryId ?? ""} onChange={(e) => setF({ ...f, categoryId: e.target.value })} className="w-auto" aria-label={t("col.category")}><option value="">{t("common.all_categories")}</option>{(key === "expenses" ? [] : lookups.data?.categories ?? []).map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}</Select>}
                {filters.includes("method") && <Select value={f.method ?? ""} onChange={(e) => setF({ ...f, method: e.target.value })} className="w-auto" aria-label={t("col.method")}><option value="">{t("common.all_methods")}</option>{["CASH", "CARD", "WALLET", "BANK_TRANSFER", "OTHER"].map((m) => <option key={m} value={m}>{t(`status.${m}`)}</option>)}</Select>}
                {filters.includes("status") && <Select value={f.status ?? ""} onChange={(e) => setF({ ...f, status: e.target.value })} className="w-auto" aria-label={t("col.status")}><option value="">{t("common.all_statuses")}</option>{(STATUS_OPTS[key] ?? []).map((m) => <option key={m} value={m}>{t(key === "stock_movements" ? `movement.${m}` : `status.${m}`)}</option>)}</Select>}
              </FilterBar>
              {rep.error ? <ErrorState error={rep.error} onRetry={rep.reload} /> : <ReportTable data={rep.data} loading={rep.loading} />}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
