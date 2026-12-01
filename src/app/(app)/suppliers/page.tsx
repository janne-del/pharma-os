"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, type Column } from "@/components/ui";
import { SupplierForm } from "@/components/forms/supplier-form";

type Row = { id: string; code: string; name: string; companyName: string | null; contactPerson: string | null; phone: string | null; paymentTermsDays: number; balance: string; status: string };

export default function SuppliersPage() {
  const { t, money, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/suppliers");
  const [open, setOpen] = useState(false);
  const cols: Column<Row>[] = [
    { key: "code", header: t("col.code"), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
    { key: "name", header: t("col.name"), sortable: true, render: (r) => <div><p className="font-medium">{r.name}</p><p className="text-xs text-ink-500">{r.companyName}</p></div> },
    { key: "contact", header: t("col.contact"), render: (r) => <div><p>{r.contactPerson ?? "—"}</p><p className="text-xs text-ink-500" dir="ltr">{r.phone}</p></div> },
    { key: "terms", header: t("col.payment_terms"), align: "end", render: (r) => t("suppliers.days", { n: r.paymentTermsDays }) },
    { key: "balance", header: t("col.balance"), align: "end", render: (r) => <span className={Number(r.balance) > 0 ? "font-semibold text-amber-800" : ""}>{money(r.balance)}</span> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.suppliers")} subtitle={t("suppliers.subtitle")} actions={<>
        <ExportMenu url={list.exportUrl} perm="suppliers.export" printHref="/print/report/supplier_balances" />
        {can("suppliers.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("suppliers.new")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} className="w-full sm:w-72" />
          <Select value={list.filters.status ?? "ACTIVE"} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="ACTIVE">{t("status.ACTIVE")}</option><option value="ARCHIVED">{t("status.ARCHIVED")}</option>
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/suppliers/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {open && <SupplierForm onClose={() => setOpen(false)} onSaved={(s) => router.push(`/suppliers/${s.id}`)} />}
    </div>
  );
}
