"use client";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Pencil, Wallet, Archive, RotateCcw } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api, qs } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, Stat, Tabs, DataTable, StatusBadge, Skeleton, ExportMenu, DateRangeFilter, presetRange, useConfirm, useToast, Badge, type Range } from "@/components/ui";
import { SupplierForm, SupplierPaymentDialog } from "@/components/forms/supplier-form";

type S = Record<string, unknown> & { id: string; code: string; name: string; status: string; balance: string; paymentTermsDays: number;
  purchaseOrders: { id: string; number: string; status: string; total: string; createdAt: string }[];
  receipts: { id: string; number: string; supplierInvoiceNo: string | null; totalCost: string; paidAmount: string; confirmedAt: string }[];
  prices: { medicine: string; last_cost: string; min_cost: string; max_cost: string; last_date: string }[];
  returnsToSupplier: { id: string; date: string; amount: string; reference: string | null; notes: string | null }[] };
type Stmt = { opening: string; closing: string; rows: { id: string; date: string; type: string; reference: string | null; method: string | null; notes: string | null; debit: string; credit: string; balance: string }[] };

export default function SupplierDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, money, date, dateTime, can, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: s, reload } = useApi<S>(`/api/suppliers/${id}`);
  const [tab, setTab] = useState<"statement" | "orders" | "receipts" | "prices" | "returns">("statement");
  const [range, setRange] = useState<Range>(presetRange("90d"));
  const stmtUrl = `/api/suppliers/${id}/statement${qs({ from: range.from, to: range.to })}`;
  const stmt = useApi<Stmt>(tab === "statement" ? stmtUrl : null);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  if (!s) return <Skeleton className="h-96" />;
  const archive = async () => {
    const restore = s.status === "ARCHIVED";
    if (!(await confirm({ title: restore ? t("common.restore") : t("common.archive"), danger: !restore }))) return;
    try { await api(`/api/suppliers/${id}${restore ? "?restore=1" : ""}`, { method: "DELETE" }); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div>
      <PageHeader back={<Link href="/suppliers" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("nav.suppliers")}</Link>}
        title={<span className="flex items-center gap-3">{s.name} <StatusBadge status={s.status} /></span>} subtitle={s.code}
        actions={<>
          {can("suppliers.delete") && <Button variant="secondary" icon={s.status === "ARCHIVED" ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />} onClick={archive}>{s.status === "ARCHIVED" ? t("common.restore") : t("common.archive")}</Button>}
          {can("suppliers.edit") && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>{t("common.edit")}</Button>}
          {can("suppliers.pay") && <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setPay(true)}>{t("suppliers.record_payment")}</Button>}
        </>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t("suppliers.outstanding")} value={money(s.balance)} tone={Number(s.balance) > 0 ? "amber" : "brand"} />
        <Stat label={t("col.payment_terms")} value={t("suppliers.days", { n: s.paymentTermsDays })} tone="gray" />
        <Stat label={t("po.receipts")} value={s.receipts.length} tone="blue" />
      </div>
      <div className="grid gap-6 xl:grid-cols-4">
        <Card><CardHeader title={t("customers.contact")} /><CardBody><KV cols={1} items={[[t("col.company"), s.companyName as string], [t("col.contact"), s.contactPerson as string], [t("col.phone"), <span key="p" dir="ltr">{(s.phone as string) ?? "—"}</span>], [t("col.email"), s.email as string], [t("col.address"), s.address as string], [t("col.notes"), s.notes as string]]} /></CardBody></Card>
        <Card className="xl:col-span-3">
          <div className="px-4 pt-2"><Tabs value={tab} onChange={setTab} tabs={[{ key: "statement", label: t("suppliers.statement") }, { key: "orders", label: t("nav.purchase_orders") }, { key: "receipts", label: t("po.receipts") }, { key: "prices", label: t("medicines.price_history") }, { key: "returns", label: t("suppliers.returns") }]} /></div>
          {tab === "statement" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
                <DateRangeFilter value={range} onChange={setRange} presets={["30d", "90d", "this_month", "last_month", "this_year"]} />
                <ExportMenu url={stmtUrl} perm="suppliers.export" printHref={`/print/supplier-statement/${id}${qs({ from: range.from, to: range.to })}`} />
              </div>
              {stmt.data && <p className="px-4 py-2 text-xs text-ink-500">{t("suppliers.opening_balance")}: <b>{money(stmt.data.opening)}</b> · {t("suppliers.closing_balance")}: <b>{money(stmt.data.closing)}</b></p>}
              <DataTable dense loading={stmt.loading} rows={stmt.data?.rows} columns={[
                { key: "date", header: t("col.date"), render: (r) => dateTime(r.date) }, { key: "type", header: t("col.type"), render: (r) => <Badge>{t(`suppliertxn.${r.type}`)}</Badge> },
                { key: "reference", header: t("col.reference"), render: (r) => <span className="text-xs">{r.reference ?? "—"}{r.method ? ` · ${t(`status.${r.method}`)}` : ""}</span> },
                { key: "debit", header: t("col.debit"), align: "end", render: (r) => (r.debit ? money(r.debit, false) : "") }, { key: "credit", header: t("col.credit"), align: "end", render: (r) => (r.credit ? money(r.credit, false) : "") },
                { key: "balance", header: t("col.balance"), align: "end", render: (r) => <span className="font-medium tabular-nums">{money(r.balance, false)}</span> },
              ]} />
            </>
          )}
          {tab === "orders" && <DataTable dense rows={s.purchaseOrders} onRowClick={(r) => router.push(`/purchase-orders/${r.id}`)} columns={[{ key: "n", header: t("col.number"), render: (r) => r.number }, { key: "d", header: t("col.date"), render: (r) => date(r.createdAt) }, { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> }, { key: "t", header: t("col.total"), align: "end", render: (r) => money(r.total) }]} />}
          {tab === "receipts" && <DataTable dense rows={s.receipts} onRowClick={(r) => router.push(`/purchases/${r.id}`)} columns={[{ key: "n", header: t("col.number"), render: (r) => r.number }, { key: "i", header: t("col.supplier_invoice"), render: (r) => r.supplierInvoiceNo ?? "—" }, { key: "d", header: t("col.date"), render: (r) => date(r.confirmedAt) }, { key: "t", header: t("col.total"), align: "end", render: (r) => money(r.totalCost) }, { key: "p", header: t("col.paid"), align: "end", render: (r) => money(r.paidAmount) }]} />}
          {tab === "prices" && <DataTable dense rows={s.prices} rowKey={(r) => r.medicine} columns={[{ key: "m", header: t("col.medicine"), render: (r) => r.medicine }, { key: "l", header: t("suppliers.last_cost"), align: "end", render: (r) => money(r.last_cost) }, { key: "mn", header: t("suppliers.min_cost"), align: "end", render: (r) => money(r.min_cost) }, { key: "mx", header: t("suppliers.max_cost"), align: "end", render: (r) => money(r.max_cost) }, { key: "d", header: t("col.date"), render: (r) => date(r.last_date) }]} />}
          {tab === "returns" && <DataTable dense rows={s.returnsToSupplier} columns={[{ key: "d", header: t("col.date"), render: (r) => dateTime(r.date) }, { key: "r", header: t("col.reference"), render: (r) => r.reference }, { key: "n", header: t("col.notes"), render: (r) => <span className="text-xs">{r.notes}</span> }, { key: "a", header: t("col.credit"), align: "end", render: (r) => money(-Number(r.amount)) }]} />}
        </Card>
      </div>
      {edit && <SupplierForm initial={s} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
      {pay && <SupplierPaymentDialog supplierId={id} balance={s.balance} onClose={() => setPay(false)} onDone={() => { setPay(false); reload(); stmt.reload(); }} />}
    </div>
  );
}
