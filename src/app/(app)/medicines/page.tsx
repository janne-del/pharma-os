"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Upload, Tags } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useList } from "@/lib/client/use-list";
import { useApi } from "@/lib/client/hooks";
import { Button, Card, PageHeader, DataTable, Pagination, SearchInput, FilterBar, ExportMenu, Select, Badge, type Column } from "@/components/ui";
import { MedicineForm } from "@/components/forms/medicine-form";
import { ImportDialog } from "./import-dialog";
import { CategoriesDialog } from "./categories-dialog";

type Row = { id: string; sku: string; barcode: string | null; name: string; nameAr: string | null; genericName: string | null; strength: string | null; dosageForm: string | null; sellingPrice: string; purchasePrice: string | null; stock: number; reorderLevel: number; minStock: number; requiresPrescription: boolean; status: string; category: { name: string; nameAr: string } };

export default function MedicinesPage() {
  const { t, money, num, name, can } = useApp();
  const router = useRouter();
  const list = useList<Row>("/api/medicines", { sort: { sort: "name", dir: "asc" } });
  const lookups = useApi<{ categories: { id: string; name: string; nameAr: string }[] }>("/api/lookups");
  const [form, setForm] = useState(false);
  const [imp, setImp] = useState(false);
  const [cats, setCats] = useState(false);
  const cols: Column<Row>[] = [
    { key: "name", header: t("col.medicine"), sortable: true, render: (r) => (
      <div className="min-w-[180px]"><p className="font-medium text-ink-900">{name(r)} {r.requiresPrescription && <Badge tone="violet" className="ms-1">Rx</Badge>}</p><p className="text-xs text-ink-500">{[r.genericName, r.strength, r.dosageForm].filter(Boolean).join(" · ")}</p></div>
    ) },
    { key: "sku", header: t("col.sku"), sortable: true, render: (r) => <span className="font-mono text-xs" dir="ltr">{r.sku}</span> },
    { key: "barcode", header: t("col.barcode"), render: (r) => <span className="font-mono text-xs" dir="ltr">{r.barcode ?? "—"}</span> },
    { key: "category", header: t("col.category"), render: (r) => name(r.category) },
    { key: "purchasePrice", header: t("col.purchase_price"), align: "end", hidden: !can("inventory.view_cost"), render: (r) => <span className="tabular-nums">{money(r.purchasePrice)}</span> },
    { key: "sellingPrice", header: t("col.selling_price"), align: "end", sortable: true, render: (r) => <span className="tabular-nums font-medium">{money(r.sellingPrice)}</span> },
    { key: "stock", header: t("col.saleable"), align: "end", render: (r) => <Badge tone={r.stock === 0 ? "red" : r.stock <= Math.max(r.reorderLevel, r.minStock) ? "amber" : "green"}>{num(r.stock)}</Badge> },
  ];
  return (
    <div>
      <PageHeader title={t("nav.medicines")} subtitle={t("medicines.subtitle")} actions={<>
        {can("medicines.edit") && <Button variant="secondary" icon={<Tags className="h-4 w-4" />} onClick={() => setCats(true)}>{t("medicines.categories")}</Button>}
        {can("medicines.import") && <Button variant="secondary" icon={<Upload className="h-4 w-4" />} onClick={() => setImp(true)}>{t("common.import")}</Button>}
        <ExportMenu url={list.exportUrl} perm="medicines.export" printHref={`/print/barcodes${list.filters.categoryId ? `?categoryId=${list.filters.categoryId}` : ""}`} />
        {can("medicines.create") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setForm(true)}>{t("medicines.new")}</Button>}
      </>} />
      <Card>
        <FilterBar>
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("medicines.search")} className="w-full sm:w-80" />
          <Select value={list.filters.categoryId ?? ""} onChange={(e) => list.setFilter("categoryId", e.target.value)} className="w-auto" aria-label={t("col.category")}>
            <option value="">{t("common.all_categories")}</option>
            {lookups.data?.categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
          </Select>
          <Select value={list.filters.status ?? "ACTIVE"} onChange={(e) => list.setFilter("status", e.target.value)} className="w-auto" aria-label={t("col.status")}>
            <option value="ACTIVE">{t("status.ACTIVE")}</option>
            <option value="ARCHIVED">{t("status.ARCHIVED")}</option>
          </Select>
          <Select value={list.filters.rx ?? ""} onChange={(e) => list.setFilter("rx", e.target.value)} className="w-auto" aria-label="Rx">
            <option value="">{t("medicines.all_types")}</option>
            <option value="1">{t("medicines.rx_only")}</option>
          </Select>
        </FilterBar>
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} onSort={list.setSort} onRowClick={(r) => router.push(`/medicines/${r.id}`)} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {form && <MedicineForm onClose={() => setForm(false)} onSaved={(m) => { setForm(false); router.push(`/medicines/${m.id}`); }} />}
      {imp && <ImportDialog onClose={() => { setImp(false); list.reload(); }} />}
      {cats && <CategoriesDialog onClose={() => setCats(false)} />}
    </div>
  );
}
