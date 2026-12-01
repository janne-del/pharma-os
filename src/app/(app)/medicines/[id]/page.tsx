"use client";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Pencil, Archive, RotateCcw, Barcode } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, Stat, Tabs, DataTable, StatusBadge, Badge, Skeleton, ErrorState, useConfirm, useToast, type Column } from "@/components/ui";
import { MedicineForm } from "@/components/forms/medicine-form";

type Batch = { id: string; batchNumber: string; expiryDate: string; quantityAvailable: number; quantityReceived: number; status: string; purchasePrice: string | null; location: string | null; supplier: { name: string } | null };
type M = Record<string, unknown> & {
  id: string; name: string; nameAr: string | null; sku: string; barcode: string | null; status: string; sellingPrice: string; purchasePrice: string | null; saleable: number; minStock: number; reorderLevel: number; maxStock: number | null;
  category: { name: string; nameAr: string }; manufacturer: { name: string } | null; batches: Batch[]; requiresPrescription: boolean; isControlled: boolean;
  priceHistory: { id: string; createdAt: string; oldSellingPrice: string; newSellingPrice: string; oldPurchasePrice: string | null; newPurchasePrice: string | null; source: string; reason: string | null }[];
  movements: { id: string; createdAt: string; type: string; quantity: number; previousQty: number; newQty: number; batch: { batchNumber: string }; notes: string | null }[];
  purchases: { id: string; quantity: number; unitCost: string | null; batchNumber: string; receipt: { number: string; confirmedAt: string; supplier: { name: string } } }[];
};

export default function MedicineDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, money, num, date, dateTime, name, can, dir, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: m, loading, error, reload } = useApi<M>(`/api/medicines/${id}`);
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<"batches" | "movements" | "prices" | "purchases">("batches");
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  if (error) return <Card><ErrorState error={error} onRetry={reload} /></Card>;
  if (loading || !m) return <Skeleton className="h-96 rounded-xl" />;
  const archive = async () => {
    const restore = m.status === "ARCHIVED";
    if (!(await confirm({ title: restore ? t("medicines.restore") : t("medicines.archive"), message: restore ? undefined : t("medicines.archive_msg"), danger: !restore }))) return;
    try { await api(`/api/medicines/${m.id}${restore ? "?restore=1" : ""}`, { method: "DELETE" }); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const batchCols: Column<Batch>[] = [
    { key: "batchNumber", header: t("col.batch"), render: (b) => <span className="font-mono text-xs" dir="ltr">{b.batchNumber}</span> },
    { key: "expiryDate", header: t("col.expiry"), render: (b) => date(b.expiryDate, true) },
    { key: "status", header: t("col.status"), render: (b) => <StatusBadge status={b.status} /> },
    { key: "q", header: t("col.available"), align: "end", render: (b) => <span className="tabular-nums">{num(b.quantityAvailable)} / {num(b.quantityReceived)}</span> },
    { key: "cost", header: t("col.unit_cost"), align: "end", hidden: !can("inventory.view_cost"), render: (b) => money(b.purchasePrice) },
    { key: "supplier", header: t("col.supplier"), render: (b) => b.supplier?.name ?? "—" },
    { key: "location", header: t("col.location"), render: (b) => b.location ?? "—" },
  ];
  return (
    <div>
      <PageHeader back={<Link href="/medicines" className="mb-2 inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800"><Back className="h-3.5 w-3.5" />{t("nav.medicines")}</Link>}
        title={<span className="flex flex-wrap items-center gap-2">{name(m)} <StatusBadge status={m.status} />{m.requiresPrescription && <Badge tone="violet">Rx</Badge>}{m.isControlled && <Badge tone="red">{t("medicines.controlled")}</Badge>}</span>}
        subtitle={[m.genericName, m.strength, m.dosageForm].filter(Boolean).join(" · ") as string}
        actions={<>
          <Button variant="secondary" icon={<Barcode className="h-4 w-4" />} onClick={() => window.open(`/print/barcodes?ids=${m.id}`, "_blank")}>{t("medicines.print_barcode")}</Button>
          {can("medicines.delete") && <Button variant="secondary" icon={m.status === "ARCHIVED" ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />} onClick={archive}>{m.status === "ARCHIVED" ? t("medicines.restore") : t("medicines.archive")}</Button>}
          {can("medicines.edit") && <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>{t("common.edit")}</Button>}
        </>} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("col.saleable")} value={num(m.saleable)} tone={m.saleable === 0 ? "red" : m.saleable <= Math.max(m.reorderLevel, m.minStock) ? "amber" : "brand"} sub={`${t("col.reorder_level")}: ${num(Math.max(m.reorderLevel, m.minStock))}`} />
        <Stat label={t("col.selling_price")} value={money(m.sellingPrice)} tone="blue" />
        {m.purchasePrice !== null && <Stat label={t("col.purchase_price")} value={money(m.purchasePrice)} tone="gray" sub={Number(m.sellingPrice) ? `${t("col.margin")}: ${(((Number(m.sellingPrice) - Number(m.purchasePrice)) / Number(m.sellingPrice)) * 100).toFixed(1)}%` : undefined} />}
        <Stat label={t("medicines.active_batches")} value={num(m.batches.filter((b) => b.quantityAvailable > 0).length)} tone="violet" />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("medicines.details")} />
          <CardBody>
            <KV cols={1} items={[
              [t("col.sku"), <span key="s" dir="ltr" className="font-mono">{m.sku}</span>], [t("col.barcode"), <span key="b" dir="ltr" className="font-mono">{m.barcode ?? "—"}</span>],
              [t("col.category"), name(m.category)], [t("col.manufacturer"), m.manufacturer?.name], [t("col.brand"), m.brandName as string],
              [t("col.package"), m.packageDescription as string], [t("col.unit"), m.unit as string], [t("col.tax_rate"), `${m.taxRate}%`],
              [t("col.storage_notes"), m.storageNotes as string], [t("col.updated"), dateTime(m.updatedAt)],
            ]} />
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <div className="px-4 pt-2">
            <Tabs value={tab} onChange={setTab} tabs={[{ key: "batches", label: t("nav.batches") }, { key: "movements", label: t("inventory.movements") }, { key: "prices", label: t("medicines.price_history") }, { key: "purchases", label: t("medicines.purchase_history") }]} />
          </div>
          {tab === "batches" && <DataTable columns={batchCols} rows={m.batches} dense onRowClick={(b) => router.push(`/batches?q=${encodeURIComponent(b.batchNumber)}`)} />}
          {tab === "movements" && <DataTable dense rows={m.movements} columns={[
            { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) }, { key: "type", header: t("col.type"), render: (r) => <Badge>{t(`movement.${r.type}`)}</Badge> },
            { key: "batch", header: t("col.batch"), render: (r) => <span dir="ltr" className="font-mono text-xs">{r.batch.batchNumber}</span> },
            { key: "quantity", header: t("col.quantity"), align: "end", render: (r) => <span className={r.quantity < 0 ? "text-red-700" : "text-emerald-700"} dir="ltr">{r.quantity > 0 ? "+" : ""}{r.quantity}</span> },
            { key: "newQty", header: t("col.new"), align: "end", render: (r) => `${r.previousQty} → ${r.newQty}` },
          ]} />}
          {tab === "prices" && <DataTable dense rows={m.priceHistory} columns={[
            { key: "createdAt", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
            { key: "sell", header: t("col.selling_price"), render: (r) => <span className="tabular-nums">{money(r.oldSellingPrice, false)} → {money(r.newSellingPrice, false)}</span> },
            { key: "buy", header: t("col.purchase_price"), hidden: !can("inventory.view_cost"), render: (r) => <span className="tabular-nums">{money(r.oldPurchasePrice, false)} → {money(r.newPurchasePrice, false)}</span> },
            { key: "source", header: t("col.source"), render: (r) => t(`medicines.source_${r.source}`) }, { key: "reason", header: t("col.reason"), render: (r) => r.reason ?? "—" },
          ]} />}
          {tab === "purchases" && <DataTable dense rows={m.purchases} columns={[
            { key: "d", header: t("col.date"), render: (r) => date(r.receipt.confirmedAt) }, { key: "n", header: t("col.number"), render: (r) => r.receipt.number },
            { key: "s", header: t("col.supplier"), render: (r) => r.receipt.supplier.name }, { key: "b", header: t("col.batch"), render: (r) => r.batchNumber },
            { key: "q", header: t("col.quantity"), align: "end", render: (r) => num(r.quantity) }, { key: "c", header: t("col.unit_cost"), align: "end", hidden: !can("inventory.view_cost"), render: (r) => money(r.unitCost) },
          ]} />}
        </Card>
      </div>
      {edit && <MedicineForm initial={m} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </div>
  );
}
