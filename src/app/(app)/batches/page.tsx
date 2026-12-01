"use client";
import { useState } from "react";
import { Settings2, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, Select, StatusBadge, Drawer, KV, Badge, Alert, Checkbox, type Column } from "@/components/ui";
import { AdjustmentDialog, BatchStatusDialog, type BatchLite } from "@/components/forms/batch-actions";

type Row = BatchLite & { location: string | null; notes: string | null; quantityReceived: number; quantityReserved: number; purchaseDate: string | null; sellingPrice: string | null; createdAt: string; medicine: { name: string; nameAr: string | null; strength: string | null; sku: string } };
type Detail = Row & { ledgerQuantity: number; reconciled: boolean; receiptItem: { receipt: { number: string; supplierInvoiceNo: string | null } } | null; movements: { id: string; createdAt: string; type: string; quantity: number; previousQty: number; newQty: number; notes: string | null }[] };

export default function BatchesPage() {
  const { t, money, num, date, name, can } = useApp();
  const list = useList<Row>("/api/batches", { sort: { sort: "expiryDate", dir: "asc" } });
  const [sel, setSel] = useState<Row | null>(null);
  const cols: Column<Row>[] = [
    { key: "medicine", header: t("col.medicine"), render: (r) => <div><p className="font-medium">{name(r.medicine)}</p><p className="text-xs text-ink-500">{r.medicine.strength}</p></div> },
    { key: "batchNumber", header: t("col.batch"), sortable: true, render: (r) => <span dir="ltr" className="font-mono text-xs">{r.batchNumber}</span> },
    { key: "expiryDate", header: t("col.expiry"), sortable: true, render: (r) => date(r.expiryDate, true) },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "quantityAvailable", header: t("col.available"), align: "end", sortable: true, render: (r) => <span className="tabular-nums">{num(r.quantityAvailable)} <span className="text-xs text-ink-400">/ {num(r.quantityReceived)}</span></span> },
    { key: "purchasePrice", header: t("col.unit_cost"), align: "end", hidden: !can("inventory.view_cost"), render: (r) => money(r.purchasePrice) },
    { key: "value", header: t("col.cost_value"), align: "end", hidden: !can("inventory.view_cost"), render: (r) => money(Number(r.purchasePrice) * r.quantityAvailable) },
    { key: "supplier", header: t("col.supplier"), render: (r) => r.supplier?.name ?? "—" },
    { key: "location", header: t("col.location"), render: (r) => r.location ?? "—" },
  ];
  return (
    <div>
      <PageHeader title={t("nav.batches")} subtitle={t("batches.subtitle")} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("batches.search")} className="w-full sm:w-80" />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["ACTIVE", "QUARANTINED", "DAMAGED", "RECALLED", "EXPIRED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Checkbox label={t("batches.include_empty")} checked={list.filters.inStock === "0"} onChange={(e) => list.setFilter("inStock", e.target.checked ? "0" : "")} />
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={setSel} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {sel && <BatchDrawer id={sel.id} onClose={() => setSel(null)} onChanged={list.reload} />}
    </div>
  );
}

function BatchDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { t, money, num, date, dateTime, name, can } = useApp();
  const { data: b, reload } = useApi<Detail>(`/api/batches/${id}`);
  const [status, setStatus] = useState(false);
  const [adj, setAdj] = useState(false);
  const done = () => { setStatus(false); setAdj(false); reload(); onChanged(); };
  return (
    <Drawer open onClose={onClose} width="lg" title={b ? `${name(b.medicine)} · ${b.batchNumber}` : t("common.loading")}
      footer={b && <>
        {can("adjustments.create") && <Button variant="secondary" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setAdj(true)}>{t("adjustments.new")}</Button>}
        {can(["batches.edit", "batches.manage", "expiry.manage"]) && <Button icon={<Settings2 className="h-4 w-4" />} onClick={() => setStatus(true)}>{t("batches.manage")}</Button>}
      </>}>
      {b && (
        <div className="space-y-6">
          {!b.reconciled && <Alert tone="red">{t("batches.not_reconciled", { ledger: b.ledgerQuantity, actual: b.quantityAvailable })}</Alert>}
          <KV items={[
            [t("col.status"), <StatusBadge key="s" status={b.status} />], [t("col.expiry"), date(b.expiryDate, true)],
            [t("col.available"), num(b.quantityAvailable)], [t("col.received"), num(b.quantityReceived)],
            [t("col.unit_cost"), can("inventory.view_cost") ? money(b.purchasePrice) : "—"], [t("col.supplier"), b.supplier?.name],
            [t("col.receipt"), b.receiptItem?.receipt.number], [t("col.supplier_invoice"), b.receiptItem?.receipt.supplierInvoiceNo],
            [t("col.purchase_date"), date(b.purchaseDate)], [t("col.location"), b.location], [t("batches.ledger"), <Badge key="l" tone={b.reconciled ? "green" : "red"}>{num(b.ledgerQuantity)}</Badge>], [t("col.notes"), b.notes],
          ]} />
          <div>
            <h4 className="mb-2 text-sm font-semibold">{t("inventory.movements")}</h4>
            <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200 text-sm">
              {b.movements.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div><p>{t(`movement.${m.type}`)}</p><p className="text-xs text-ink-500">{dateTime(m.createdAt)}{m.notes ? ` · ${m.notes}` : ""}</p></div>
                  <span dir="ltr" className="tabular-nums text-xs">{m.quantity > 0 ? "+" : ""}{m.quantity} ({m.previousQty} → {m.newQty})</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {b && status && <BatchStatusDialog batch={b} onClose={() => setStatus(false)} onDone={done} />}
      {b && adj && <AdjustmentDialog batch={b} onClose={() => setAdj(false)} onDone={done} />}
    </Drawer>
  );
}
