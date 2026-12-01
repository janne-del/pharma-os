"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, Badge, Stat, Tabs, DateRangeFilter, presetRange, type Column, type Range } from "@/components/ui";
import { AdjustmentDialog } from "@/components/forms/batch-actions";

type Row = { id: string; sku: string; name: string; nameAr: string | null; strength: string | null; category: string; categoryAr: string; saleable: number; blocked: number; reorder: number; value: string | null; batches: number; nextExpiry: string | null; sellingPrice: string };
type Mv = { id: string; createdAt: string; type: string; quantity: number; previousQty: number; newQty: number; medicine: { name: string; nameAr: string | null }; batch: { batchNumber: string }; user: string | null; approver: string | null; notes: string | null; referenceType: string | null };

export default function InventoryPage() {
  const { t } = useApp();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"stock" | "movements">(sp.get("tab") === "movements" ? "movements" : "stock");
  return (
    <div>
      <PageHeader title={t("nav.inventory")} subtitle={t("inventory.subtitle")} />
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ key: "stock", label: t("inventory.stock_overview") }, { key: "movements", label: t("inventory.movements") }]} /></div>
      {tab === "stock" ? <Stock /> : <Movements />}
    </div>
  );
}

function Stock() {
  const { t, money, num, date, can, locale } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/inventory", { sort: { sort: "name", dir: "asc" }, filters: { filter: "all" } });
  const lookups = useApi<{ categories: { id: string; name: string; nameAr: string }[] }>("/api/lookups");
  const [adj, setAdj] = useState(false);
  const summary = list.data?.summary as { units: number; value: string | null } | undefined;
  const cols: Column<Row>[] = [
    { key: "name", header: t("col.medicine"), sortable: true, render: (r) => <div><p className="font-medium">{locale === "ar" ? r.nameAr || r.name : r.name}</p><p className="text-xs text-ink-500" dir="ltr">{r.sku}{r.strength ? ` · ${r.strength}` : ""}</p></div> },
    { key: "category", header: t("col.category"), render: (r) => (locale === "ar" ? r.categoryAr : r.category) },
    { key: "saleable", header: t("col.saleable"), align: "end", sortable: true, render: (r) => <Badge tone={r.saleable === 0 ? "red" : r.saleable <= r.reorder ? "amber" : "green"}>{num(r.saleable)}</Badge> },
    { key: "blocked", header: t("col.blocked"), align: "end", render: (r) => (r.blocked ? <span className="text-red-700">{num(r.blocked)}</span> : "—") },
    { key: "reorder", header: t("col.reorder_level"), align: "end", render: (r) => num(r.reorder) },
    { key: "batches", header: t("nav.batches"), align: "end", render: (r) => num(r.batches) },
    { key: "nextExpiry", header: t("inventory.next_expiry"), render: (r) => date(r.nextExpiry, true) },
    { key: "value", header: t("col.cost_value"), align: "end", sortable: true, hidden: !can("inventory.view_cost"), render: (r) => <span className="tabular-nums">{money(r.value)}</span> },
  ];
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("dashboard.units_in_stock")} value={summary ? num(summary.units) : "…"} />
        {summary?.value != null && <Stat label={t("dashboard.stock_value")} value={money(summary.value)} sub={t("dashboard.at_cost")} tone="blue" />}
      </div>
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-72" />
          <Select value={list.filters.filter} onChange={(e) => list.setFilter("filter", e.target.value)} className="w-auto" aria-label={t("common.filter")}>
            {["all", "low", "out", "blocked"].map((f) => <option key={f} value={f}>{t(`inventory.filter_${f}`)}</option>)}
          </Select>
          <Select value={list.filters.categoryId ?? ""} onChange={(e) => list.setFilter("categoryId", e.target.value)} className="w-auto" aria-label={t("col.category")}>
            <option value="">{t("common.all_categories")}</option>
            {lookups.data?.categories.map((c) => <option key={c.id} value={c.id}>{locale === "ar" ? c.nameAr : c.name}</option>)}
          </Select>
          <div className="ms-auto flex gap-2">
            <ExportMenu url={list.exportUrl} perm="inventory.export" printHref={`/print/report/inventory_current`} />
            {can("adjustments.create") && <Button variant="secondary" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setAdj(true)}>{t("adjustments.new")}</Button>}
          </div>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/medicines/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {adj && <AdjustmentDialog onClose={() => setAdj(false)} onDone={() => { setAdj(false); list.reload(); }} />}
    </>
  );
}

function Movements() {
  const { t, dateTime, name } = useApp();
  const [range, setRange] = useState<Range>(presetRange("7d"));
  const list = useList<Mv>("/api/inventory/movements", { filters: { from: range.from, to: range.to } });
  const cols: Column<Mv>[] = [
    { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
    { key: "medicine", header: t("col.medicine"), render: (r) => name(r.medicine) },
    { key: "batch", header: t("col.batch"), render: (r) => <span dir="ltr" className="font-mono text-xs">{r.batch.batchNumber}</span> },
    { key: "type", header: t("col.type"), render: (r) => <Badge>{t(`movement.${r.type}`)}</Badge> },
    { key: "quantity", header: t("col.quantity"), align: "end", render: (r) => <span dir="ltr" className={r.quantity < 0 ? "text-red-700" : r.quantity > 0 ? "text-emerald-700" : ""}>{r.quantity > 0 ? "+" : ""}{r.quantity}</span> },
    { key: "q", header: t("col.previous_new"), align: "end", render: (r) => <span dir="ltr" className="tabular-nums">{r.previousQty} → {r.newQty}</span> },
    { key: "user", header: t("col.user"), render: (r) => r.user ?? "—" },
    { key: "approver", header: t("col.approved_by"), render: (r) => r.approver ?? "—" },
    { key: "notes", header: t("col.notes"), render: (r) => <span className="text-xs text-ink-500">{r.notes ?? "—"}</span> },
  ];
  return (
    <Card>
      <FilterBar>
        <DateRangeFilter value={range} onChange={(r) => { setRange(r); list.setFilters({ from: r.from, to: r.to }); }} />
        <Select value={list.filters.type ?? ""} onChange={(e) => list.setFilter("type", e.target.value)} className="w-auto" aria-label={t("col.type")}>
          <option value="">{t("common.all_types")}</option>
          {["PURCHASE_RECEIPT", "SALE", "SALE_VOID", "RETURN", "ADJUSTMENT", "DAMAGE", "EXPIRY_REMOVAL", "TRANSFER_OUT", "TRANSFER_IN", "CORRECTION", "SUPPLIER_RETURN", "STATUS_CHANGE"].map((x) => <option key={x} value={x}>{t(`movement.${x}`)}</option>)}
        </Select>
      </FilterBar>
      <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} dense />
      {list.pagination && <Pagination {...list.pagination} />}
    </Card>
  );
}
