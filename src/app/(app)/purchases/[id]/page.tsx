"use client";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Ban } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, KV, StatusBadge, DataTable, Skeleton, Alert, useConfirm, useToast } from "@/components/ui";

type R = { id: string; number: string; status: string; receivedAt: string; confirmedAt: string | null; supplierInvoiceNo: string | null; totalCost: string; paidAmount: string; paymentMethod: string | null; notes: string | null; receivedBy: string; confirmedBy: string | null; supplier: { id: string; name: string }; purchaseOrder: { id: string; number: string } | null; items: { id: string; batchNumber: string; expiryDate: string; quantity: number; damagedQuantity: number; unitCost: string; sellingPrice: string | null; discrepancyNote: string | null; medicine: { name: string; nameAr: string | null; sku: string } }[] };

export default function ReceiptDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, money, num, date, dateTime, name, can, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: r, reload } = useApi<R>(`/api/receipts/${id}`);
  if (!r) return <Skeleton className="h-96" />;
  const doConfirm = async () => {
    if (!(await confirm({ title: t("purchases.confirm_receive"), message: t("purchases.confirm_msg") }))) return;
    try { await api(`/api/receipts/${id}/confirm`, { body: {} }); toast.success(t("purchases.confirmed")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const cancel = async () => {
    if (!(await confirm({ title: t("purchases.cancel_draft"), danger: true }))) return;
    try { await api(`/api/receipts/${id}`, { method: "DELETE" }); toast.success(t("common.saved")); router.push("/purchases"); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <div>
      <PageHeader back={<Link href="/purchases" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("nav.purchases")}</Link>}
        title={<span className="flex items-center gap-3">{r.number} <StatusBadge status={r.status} /></span>}
        actions={r.status === "DRAFT" && <>
          {can("purchases.create") && <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={cancel}>{t("purchases.cancel_draft")}</Button>}
          {can(["purchases.approve", "purchases.create"]) && <Button icon={<CheckCircle2 className="h-4 w-4" />} onClick={doConfirm}>{t("purchases.confirm_receive")}</Button>}
        </>} />
      {r.status === "DRAFT" && <div className="mb-4"><Alert tone="amber">{t("purchases.draft_note")}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={t("purchases.items")} />
          <DataTable dense rows={r.items} columns={[
            { key: "m", header: t("col.medicine"), render: (i) => name(i.medicine) },
            { key: "b", header: t("col.batch"), render: (i) => <span dir="ltr" className="font-mono text-xs">{i.batchNumber}</span> },
            { key: "e", header: t("col.expiry"), render: (i) => date(i.expiryDate, true) },
            { key: "q", header: t("purchases.accepted_qty"), align: "end", render: (i) => num(i.quantity) },
            { key: "d", header: t("col.damaged"), align: "end", render: (i) => (i.damagedQuantity ? <span className="text-red-700">{num(i.damagedQuantity)}</span> : "—") },
            { key: "c", header: t("col.unit_cost"), align: "end", render: (i) => money(i.unitCost, false) },
            { key: "t", header: t("col.total"), align: "end", render: (i) => money(Number(i.unitCost) * i.quantity, false) },
            { key: "n", header: t("purchases.discrepancy"), render: (i) => <span className="text-xs text-amber-800">{i.discrepancyNote ?? ""}</span> },
          ]} />
        </Card>
        <Card>
          <CardHeader title={t("po.details")} />
          <CardBody>
            <KV cols={1} items={[
              [t("col.supplier"), <Link key="s" href={`/suppliers/${r.supplier.id}`} className="text-brand-700 hover:underline">{r.supplier.name}</Link>],
              [t("nav.purchase_orders"), r.purchaseOrder ? <Link key="p" href={`/purchase-orders/${r.purchaseOrder.id}`} className="text-brand-700 hover:underline">{r.purchaseOrder.number}</Link> : "—"],
              [t("col.supplier_invoice"), r.supplierInvoiceNo], [t("col.total"), money(r.totalCost)], [t("col.paid"), `${money(r.paidAmount)}${r.paymentMethod ? ` · ${t(`status.${r.paymentMethod}`)}` : ""}`],
              [t("purchases.received_by"), `${r.receivedBy} · ${dateTime(r.receivedAt)}`], [t("purchases.confirmed_by"), r.confirmedBy ? `${r.confirmedBy} · ${dateTime(r.confirmedAt)}` : "—"], [t("col.notes"), r.notes],
            ]} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
