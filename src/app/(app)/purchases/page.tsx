"use client";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, Select, StatusBadge, type Column } from "@/components/ui";

type Row = { id: string; number: string; receivedAt: string; status: string; supplierInvoiceNo: string | null; totalCost: string; paidAmount: string; supplier: { name: string }; purchaseOrder: { number: string } | null; _count: { items: number } };

export default function PurchasesPage() {
  const { t, money, dateTime, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/receipts", { sort: { sort: "receivedAt", dir: "desc" } });
  const lookups = useApi<{ suppliers: { id: string; name: string }[] }>("/api/lookups");
  const cols: Column<Row>[] = [
    { key: "number", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "receivedAt", header: t("col.date"), sortable: true, render: (r) => dateTime(r.receivedAt) },
    { key: "supplier", header: t("col.supplier"), render: (r) => r.supplier.name },
    { key: "invoice", header: t("col.supplier_invoice"), render: (r) => r.supplierInvoiceNo ?? "—" },
    { key: "po", header: t("nav.purchase_orders"), render: (r) => r.purchaseOrder?.number ?? "—" },
    { key: "totalCost", header: t("col.total"), align: "end", sortable: true, render: (r) => <span className="tabular-nums">{money(r.totalCost)}</span> },
    { key: "paid", header: t("col.paid"), align: "end", render: (r) => money(r.paidAmount) },
    { key: "status", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.purchases")} subtitle={t("purchases.subtitle")} actions={can("purchases.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => router.push("/purchases/new")}>{t("purchases.new")}</Button>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-64" />
          <Select value={list.filters.status ?? ""} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="">{t("common.all_statuses")}</option>
            {["DRAFT", "CONFIRMED", "CANCELLED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
          <Select value={list.filters.supplierId ?? ""} onChange={(e) => list.setFilter("supplierId", e.target.value)} className="w-auto" aria-label={t("col.supplier")}>
            <option value="">{t("common.all_suppliers")}</option>
            {lookups.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/purchases/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
    </div>
  );
}
