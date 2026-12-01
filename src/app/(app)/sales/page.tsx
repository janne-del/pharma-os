"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, StatusBadge, DateRangeFilter, presetRange, type Column, type Range } from "@/components/ui";
import { SaleDrawer } from "@/components/forms/sale-drawer";

type Row = { id: string; invoiceNumber: string; createdAt: string; status: string; subtotal: string; discountTotal: string; total: string; cashier: { displayName: string }; customer: { name: string } | null; payments: { method: string; amount: string }[]; _count: { items: number } };

export default function SalesPage() {
  const { t, money, dateTime, can } = useApp();
  const [range, setRange] = useState<Range>(presetRange("7d"));
  const list = useList<Row>("/api/sales", { sort: { sort: "createdAt", dir: "desc" }, filters: { from: range.from, to: range.to } });
  const users = useApi<{ users: { id: string; displayName: string }[] }>(can("sales.view_all") ? "/api/lookups" : null);
  const [sel, setSel] = useState<string | null>(null);
  const cols: Column<Row>[] = [
    { key: "invoiceNumber", header: t("col.invoice"), sortable: true, render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
    { key: "createdAt", header: t("col.date"), sortable: true, render: (r) => dateTime(r.createdAt) },
    { key: "cashier", header: t("col.cashier"), render: (r) => r.cashier.displayName },
    { key: "customer", header: t("pos.customer"), render: (r) => r.customer?.name ?? "—" },
    { key: "items", header: t("pos.items"), align: "end", render: (r) => r._count.items },
    { key: "payments", header: t("col.method"), render: (r) => r.payments.map((p) => t(`status.${p.method}`)).join(" + ") },
    { key: "discountTotal", header: t("pos.discount"), align: "end", render: (r) => (Number(r.discountTotal) ? money(r.discountTotal) : "—") },
    { key: "total", header: t("col.total"), align: "end", sortable: true, render: (r) => <span className="font-semibold tabular-nums">{money(r.total)}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.sales")} subtitle={t("sales.subtitle")} actions={<ExportMenu url={list.exportUrl} perm="sales.export" />} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("sales.search")} className="w-full sm:w-64" />
          <DateRangeFilter value={range} onChange={(r) => { setRange(r); list.setFilters({ from: r.from, to: r.to }); }} />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["COMPLETED", "PARTIALLY_RETURNED", "RETURNED", "VOIDED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.method ?? ""} onChange={(e) => list.setFilter("method", e.target.value)} className="w-auto" aria-label={t("col.method")}>
            <option value="">{t("common.all_methods")}</option>
            {["CASH", "CARD", "WALLET", "BANK_TRANSFER", "OTHER"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          {users.data && users.data.users.length > 0 && (
            <Select value={list.filters.cashierId ?? ""} onChange={(e) => list.setFilter("cashierId", e.target.value)} className="w-auto" aria-label={t("col.cashier")}>
              <option value="">{t("common.all_users")}</option>
              {users.data.users.map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
            </Select>
          )}
          {list.data && <span className="ms-auto text-sm text-ink-600">{t("sales.period_total")}: <b className="tabular-nums">{money(list.data.sum)}</b></span>}
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => setSel(r.id)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {sel && <SaleDrawer id={sel} onClose={() => setSel(null)} onChanged={list.reload} />}
    </div>
  );
}
