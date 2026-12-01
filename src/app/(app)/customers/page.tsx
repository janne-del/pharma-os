"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, type Column } from "@/components/ui";
import { CustomerForm } from "@/components/forms/customer-form";

type Row = { id: string; name: string; phone: string | null; email: string | null; createdAt: string; _count: { sales: number } };

export default function CustomersPage() {
  const { t, num, date, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/customers");
  const [open, setOpen] = useState(false);
  const cols: Column<Row>[] = [
    { key: "name", header: t("col.name"), sortable: true, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "phone", header: t("col.phone"), render: (r) => <span dir="ltr">{r.phone ?? "—"}</span> },
    { key: "sales", header: t("customers.invoices"), align: "end", render: (r) => num(r._count.sales) },
    { key: "createdAt", header: t("col.created"), sortable: true, render: (r) => date(r.createdAt) },
  ];
  return (
    <div>
      <PageHeader title={t("nav.customers")} subtitle={t("customers.subtitle")} actions={can("customers.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("customers.new")}</Button>} />
      <Card>
        <FilterBar><SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-72" /></FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/customers/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {open && <CustomerForm onClose={() => setOpen(false)} onSaved={() => { setOpen(false); list.reload(); }} />}
    </div>
  );
}
