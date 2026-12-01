"use client";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, StatusBadge, type Column } from "@/components/ui";

type Row = { id: string; number: string; createdAt: string; expectedDate: string | null; status: string; total: string; supplier: { name: string }; _count: { items: number } };

export default function POList() {
  const { t, money, date, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/purchase-orders", { sort: { sort: "createdAt", dir: "desc" } });
  const lookups = useApi<{ suppliers: { id: string; name: string }[] }>("/api/lookups");
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "createdAt", header: t("col.date"), sortable: true, render: (r) => date(r.createdAt) },
    { key: "supplier", header: t("col.supplier"), render: (r) => r.supplier.name },
    { key: "items", header: t("pos.items"), align: "end", render: (r) => r._count.items },
    { key: "expectedDate", header: t("col.expected_date"), sortable: true, render: (r) => date(r.expectedDate, true) },
    { key: "total", header: t("col.total"), align: "end", sortable: true, render: (r) => <span className="tabular-nums">{money(r.total)}</span> },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.purchase_orders")} subtitle={t("po.subtitle")} actions={<>
        <ExportMenu url={list.exportUrl} perm="purchase_orders.export" />
        {can("purchase_orders.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => router.push("/purchase-orders/new")}>{t("po.new")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-64" />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.supplierId ?? ""} onChange={(e) => list.setFilter("supplierId", e.target.value)} className="w-auto" aria-label={t("col.supplier")}>
            <option value="">{t("common.all_suppliers")}</option>
            {lookups.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/purchase-orders/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
    </div>
  );
}
