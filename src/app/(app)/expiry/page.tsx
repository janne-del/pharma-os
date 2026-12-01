"use client";
import { useState } from "react";
import { ShieldAlert, Trash2, Truck } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, DataTable, Pagination, FilterBar, ExportMenu, StatusBadge, Badge, Stat, Alert, useConfirm, useToast, type Column } from "@/components/ui";
import { AdjustmentDialog, SupplierReturnDialog, type BatchLite } from "@/components/forms/batch-actions";
import clsx from "clsx";

type Row = BatchLite & { daysRemaining: number; stockValue: string | null; medicine: { name: string; nameAr: string | null; strength: string | null } };

export default function ExpiryPage() {
  const { t, money, num, date, name, can, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const lookups = useApi<{ expiryWindows: number[] }>("/api/lookups");
  const list = useList<Row>("/api/expiry", { filters: { window: "90" } });
  const [adj, setAdj] = useState<Row | null>(null);
  const [ret, setRet] = useState<Row | null>(null);
  const expiredSummary = list.data?.expiredSummary as { units: number; value: string | null } | undefined;
  const w = list.filters.window;
  const quarantine = async (r: Row) => {
    const c = await confirm({ title: t("expiry.quarantine"), message: t("expiry.quarantine_msg"), requireReason: true });
    if (!c) return;
    try { await api(`/api/batches/${r.id}`, { method: "PATCH", body: { status: "QUARANTINED", reason: c.reason } }); toast.success(t("common.saved")); list.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const cols: Column<Row>[] = [
    { key: "medicine", header: t("col.medicine"), render: (r) => <div><p className="font-medium">{name(r.medicine)}</p><p className="text-xs text-ink-500">{r.medicine.strength}</p></div> },
    { key: "batch", header: t("col.batch"), render: (r) => <span dir="ltr" className="font-mono text-xs">{r.batchNumber}</span> },
    { key: "qty", header: t("col.quantity"), align: "end", render: (r) => num(r.quantityAvailable) },
    { key: "expiryDate", header: t("col.expiry"), render: (r) => date(r.expiryDate, true) },
    { key: "days", header: t("col.days_left"), align: "end", render: (r) => <Badge tone={r.daysRemaining <= 0 ? "red" : r.daysRemaining <= 30 ? "amber" : "blue"}>{r.daysRemaining <= 0 ? t("expiry.expired_ago", { n: Math.abs(r.daysRemaining) }) : num(r.daysRemaining)}</Badge> },
    { key: "value", header: t("col.cost_value"), align: "end", hidden: !can("inventory.view_cost"), render: (r) => money(r.stockValue) },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "supplier", header: t("col.supplier"), render: (r) => r.supplier?.name ?? "—" },
    { key: "actions", header: "", align: "end", hidden: !can(["expiry.manage", "adjustments.create"]), render: (r) => (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        {can("expiry.manage") && r.status === "ACTIVE" && <Button size="sm" variant="ghost" icon={<ShieldAlert className="h-4 w-4" />} onClick={() => quarantine(r)}>{t("expiry.quarantine")}</Button>}
        {can("adjustments.create") && <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={() => setAdj(r)}>{t("expiry.remove")}</Button>}
        {can("expiry.manage") && r.supplier && <Button size="sm" variant="ghost" icon={<Truck className="h-4 w-4" />} onClick={() => setRet(r)}>{t("expiry.return")}</Button>}
      </div>
    ) },
  ];
  const windows = ["expired", ...(lookups.data?.expiryWindows ?? [7, 30, 60, 90, 180]).map(String)];
  return (
    <div>
      <PageHeader title={t("nav.expiry")} subtitle={t("expiry.subtitle")} actions={<ExportMenu url={list.exportUrl} perm="expiry.export" printHref={`/print/report/${w === "expired" ? "expired" : "expiry"}`} />} />
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("expiry.expired_units")} value={expiredSummary ? num(expiredSummary.units) : "…"} tone="red" sub={expiredSummary?.value != null ? money(expiredSummary.value) : undefined} />
        <Stat label={t("expiry.in_window")} value={list.data ? num(list.data.total) : "…"} tone="amber" sub={t("expiry.batches")} />
      </div>
      <Alert tone="blue">{t("expiry.policy_note")}</Alert>
      <Card className="mt-4">
        <FilterBar>
          <div className="flex flex-wrap rounded-lg border border-ink-200 bg-white p-0.5">
            {windows.map((x) => (
              <button key={x} onClick={() => list.setFilter("window", x)} className={clsx("rounded-md px-3 py-1.5 text-xs font-medium", w === x ? (x === "expired" ? "bg-red-600 text-white" : "bg-brand-700 text-white") : "text-ink-600 hover:bg-ink-100")}>
                {x === "expired" ? t("expiry.expired") : t("expiry.within_days", { n: x })}
              </button>
            ))}
            <button onClick={() => list.setFilter("window", "custom")} className={clsx("rounded-md px-3 py-1.5 text-xs font-medium", w === "custom" ? "bg-brand-700 text-white" : "text-ink-600 hover:bg-ink-100")}>{t("range.custom")}</button>
          </div>
          {w === "custom" && (
            <div className="flex items-center gap-1.5">
              <input type="date" aria-label={t("common.from")} value={list.filters.from ?? ""} onChange={(e) => list.setFilter("from", e.target.value)} className="h-9 rounded-lg border border-ink-200 px-2 text-xs" />
              <input type="date" aria-label={t("common.to")} value={list.filters.to ?? ""} onChange={(e) => list.setFilter("to", e.target.value)} className="h-9 rounded-lg border border-ink-200 px-2 text-xs" />
            </div>
          )}
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {adj && <AdjustmentDialog batch={adj} defaultType="EXPIRED" onClose={() => setAdj(null)} onDone={() => { setAdj(null); list.reload(); }} />}
      {ret && <SupplierReturnDialog batch={ret} onClose={() => setRet(null)} onDone={() => { setRet(null); list.reload(); }} />}
    </div>
  );
}
