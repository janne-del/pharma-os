"use client";
import { useState } from "react";
import { Plus, Check, X } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, DataTable, Pagination, FilterBar, Select, StatusBadge, Badge, useConfirm, useToast, type Column } from "@/components/ui";
import { AdjustmentDialog } from "@/components/forms/batch-actions";

type Row = { id: string; number: string; createdAt: string; type: string; quantity: number; delta: number; reason: string; status: string; requestedById: string; requestedBy: string; approvedBy: string | null; medicine: { name: string; nameAr: string | null }; batch: { batchNumber: string; quantityAvailable: number } };

export default function AdjustmentsPage() {
  const { t, dateTime, name, can, user, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const list = useList<Row>("/api/adjustments");
  const [open, setOpen] = useState(false);
  const decide = async (r: Row, approve: boolean) => {
    if (!(await confirm({ title: approve ? t("adjustments.approve") : t("adjustments.reject"), message: `${r.number} · ${name(r.medicine)} (${r.delta > 0 ? "+" : ""}${r.delta})`, danger: !approve }))) return;
    try { await api(`/api/adjustments/${r.id}`, { body: { approve } }); toast.success(t("common.saved")); list.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
    { key: "medicine", header: t("col.medicine"), render: (r) => <div><p>{name(r.medicine)}</p><p dir="ltr" className="text-xs text-ink-500">{r.batch.batchNumber}</p></div> },
    { key: "type", header: t("col.type"), render: (r) => <Badge>{t(`adjtype.${r.type}`)}</Badge> },
    { key: "delta", header: t("col.quantity"), align: "end", render: (r) => <span dir="ltr" className={r.delta < 0 ? "text-red-700" : "text-emerald-700"}>{r.delta > 0 ? "+" : ""}{r.delta}</span> },
    { key: "reason", header: t("common.reason"), render: (r) => <span className="text-xs">{r.reason}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "requestedBy", header: t("col.requested_by"), render: (r) => r.requestedBy },
    { key: "approvedBy", header: t("col.approved_by"), render: (r) => r.approvedBy ?? "—" },
    { key: "act", header: "", align: "end", hidden: !can("adjustments.approve"), render: (r) => r.status === "PENDING" && (r.requestedById !== user.id || user.roleKey === "owner") ? (
      <div className="flex justify-end gap-1"><Button size="sm" variant="success" icon={<Check className="h-4 w-4" />} onClick={() => decide(r, true)}>{t("common.approve")}</Button><Button size="sm" variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => decide(r, false)}>{t("common.reject")}</Button></div>
    ) : null },
  ];
  return (
    <div>
      <PageHeader title={t("nav.adjustments")} subtitle={t("adjustments.subtitle")} actions={can("adjustments.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("adjustments.new")}</Button>} />
      <Card>
        <FilterBar>
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["PENDING", "APPLIED", "REJECTED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.type ?? ""} onChange={(e) => list.setFilter("type", e.target.value)} className="w-auto" aria-label={t("col.type")}>
            <option value="">{t("common.all_types")}</option>
            {["INCREASE", "DECREASE", "DAMAGE", "EXPIRED", "MISSING", "CORRECTION"].map((s) => <option key={s} value={s}>{t(`adjtype.${s}`)}</option>)}
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {open && <AdjustmentDialog onClose={() => setOpen(false)} onDone={() => { setOpen(false); list.reload(); }} />}
    </div>
  );
}
