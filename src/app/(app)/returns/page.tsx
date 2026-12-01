"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, Dialog, Input, Field, Badge, DateRangeFilter, presetRange, useToast, type Column, type Range } from "@/components/ui";
import { SaleDrawer } from "@/components/forms/sale-drawer";

type Row = { id: string; number: string; createdAt: string; refundAmount: string; refundMethod: string; reason: string; processedBy: string; approvedBy: string | null; saleId: string; sale: { invoiceNumber: string }; items: { quantity: number; condition: string; restocked: boolean; saleItem: { medicine: { name: string } } }[] };

export default function ReturnsPage() {
  const { t, money, dateTime, can, errorText } = useApp();
  const toast = useToast();
  const [range, setRange] = useState<Range>(presetRange("30d"));
  const list = useList<Row>("/api/returns", { filters: { from: range.from, to: range.to } });
  const [find, setFind] = useState(false);
  const [inv, setInv] = useState("");
  const [sale, setSale] = useState<string | null>(null);
  const lookup = async () => {
    try { const s = await api<{ id: string }>(`/api/sales/${encodeURIComponent(inv.trim())}`); setFind(false); setSale(s.id); } catch (e) { toast.error(errorText(e)); }
  };
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
    { key: "invoice", header: t("col.invoice"), render: (r) => <button className="font-mono text-xs text-brand-700 hover:underline" onClick={(e) => { e.stopPropagation(); setSale(r.saleId); }}>{r.sale.invoiceNumber}</button> },
    { key: "items", header: t("pos.items"), render: (r) => <div className="space-y-0.5">{r.items.map((i, k) => <p key={k} className="text-xs">{i.saleItem.medicine.name} × {i.quantity} <Badge tone={i.restocked ? "green" : "gray"}>{i.restocked ? t("returns.restocked") : t(`condition.${i.condition}`)}</Badge></p>)}</div> },
    { key: "reason", header: t("common.reason"), render: (r) => <span className="text-xs">{r.reason}</span> },
    { key: "method", header: t("col.method"), render: (r) => t(`status.${r.refundMethod}`) },
    { key: "refundAmount", header: t("returns.refund_amount"), align: "end", render: (r) => <span className="tabular-nums font-medium text-red-700">{money(r.refundAmount)}</span> },
    { key: "processedBy", header: t("col.user"), render: (r) => r.processedBy },
    { key: "approvedBy", header: t("col.approved_by"), render: (r) => r.approvedBy ?? "—" },
  ];
  return (
    <div>
      <PageHeader title={t("nav.returns")} subtitle={t("returns.subtitle")} actions={can("returns.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setFind(true)}>{t("returns.new")}</Button>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("returns.search")} className="w-full sm:w-64" />
          <DateRangeFilter value={range} onChange={(r) => { setRange(r); list.setFilters({ from: r.from, to: r.to }); }} />
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {find && (
        <Dialog open onClose={() => setFind(false)} title={t("returns.find_invoice")} size="sm" footer={<Button onClick={lookup} disabled={!inv.trim()}>{t("common.search")}</Button>}>
          <form onSubmit={(e) => { e.preventDefault(); lookup(); }}><Field label={t("col.invoice")}><Input autoFocus value={inv} onChange={(e) => setInv(e.target.value)} placeholder="INV-2026-000001" dir="ltr" /></Field></form>
        </Dialog>
      )}
      {sale && <SaleDrawer id={sale} onClose={() => setSale(null)} onChanged={list.reload} />}
    </div>
  );
}
