"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Trash2, Copy } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, Field, Input, Select, Textarea, Alert, useToast } from "@/components/ui";
import { MedicinePicker } from "@/components/forms/medicine-picker";

type Line = { key: string; poItemId: string | null; medicineId: string; name: string; ordered?: number; batchNumber: string; expiryDate: string; quantity: number; damagedQuantity: number; unitCost: number; sellingPrice: string; discrepancyNote: string };
type PO = { id: string; number: string; supplierId: string; items: { id: string; medicineId: string; quantity: number; receivedQuantity: number; estimatedUnitCost: string; medicine: { name: string; nameAr: string | null } }[] };

const k = () => Math.random().toString(36).slice(2);

export default function NewReceipt() {
  const { t, money, name, errorText, can } = useApp();
  const router = useRouter();
  const toast = useToast();
  const poId = useSearchParams().get("po");
  const lookups = useApi<{ suppliers: { id: string; name: string }[]; paymentMethods: string[] }>("/api/lookups");
  const po = useApi<PO>(poId ? `/api/purchase-orders/${poId}` : null);
  const [supplierId, setSupplierId] = useState("");
  const [invoice, setInvoice] = useState("");
  const [notes, setNotes] = useState("");
  const [paid, setPaid] = useState("0");
  const [method, setMethod] = useState("CASH");
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!po.data) return;
    setSupplierId(po.data.supplierId);
    setLines(po.data.items.filter((i) => i.quantity > i.receivedQuantity).map((i) => ({ key: k(), poItemId: i.id, medicineId: i.medicineId, name: name(i.medicine), ordered: i.quantity - i.receivedQuantity, batchNumber: "", expiryDate: "", quantity: i.quantity - i.receivedQuantity, damagedQuantity: 0, unitCost: Number(i.estimatedUnitCost), sellingPrice: "", discrepancyNote: "" })));
  }, [po.data, name]);
  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((a, l) => a + l.quantity * l.unitCost, 0);
  const valid = supplierId && lines.length > 0 && lines.every((l) => l.batchNumber.trim() && l.expiryDate && l.quantity >= 0 && (l.quantity > 0 || l.damagedQuantity > 0)) && Number(paid) <= total + 1e-9;
  const submit = async (confirmNow: boolean) => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/receipts", { body: {
        purchaseOrderId: poId, supplierId, supplierInvoiceNo: invoice || null, notes: notes || null, paidAmount: Number(paid) || 0, paymentMethod: method,
        items: lines.map((l) => ({ poItemId: l.poItemId, medicineId: l.medicineId, batchNumber: l.batchNumber.trim(), expiryDate: l.expiryDate, quantity: l.quantity, damagedQuantity: l.damagedQuantity, unitCost: l.unitCost, sellingPrice: l.sellingPrice === "" ? null : Number(l.sellingPrice), discrepancyNote: l.discrepancyNote || (l.ordered !== undefined && l.quantity + l.damagedQuantity !== l.ordered ? `ordered ${l.ordered}` : null) })),
      } });
      if (confirmNow) await api(`/api/receipts/${r.id}/confirm`, { body: {} });
      toast.success(confirmNow ? t("purchases.confirmed") : t("purchases.draft_saved"));
      router.push(`/purchases/${r.id}`);
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title={po.data ? `${t("purchases.new")} · ${po.data.number}` : t("purchases.new")} subtitle={t("purchases.receive_hint")} actions={<>
        <Button variant="secondary" loading={busy} disabled={!valid} onClick={() => submit(false)}>{t("common.save_draft")}</Button>
        {can(["purchases.approve", "purchases.create"]) && <Button loading={busy} disabled={!valid} onClick={() => submit(true)}>{t("purchases.confirm_receive")}</Button>}
      </>} />
      <Alert tone="blue">{t("purchases.stock_note")}</Alert>
      <div className="mt-4 grid gap-6 xl:grid-cols-4">
        <Card className="xl:col-span-3">
          <CardHeader title={t("purchases.items")} subtitle={`${t("col.total")}: ${money(total)}`} />
          <CardBody className="space-y-4">
            {!poId && <MedicinePicker onPick={(m) => setLines((ls) => [...ls, { key: k(), poItemId: null, medicineId: m.id, name: name(m), batchNumber: "", expiryDate: "", quantity: 1, damagedQuantity: 0, unitCost: Number(m.purchasePrice ?? 0), sellingPrice: "", discrepancyNote: "" }])} />}
            <div className="space-y-3">
              {lines.map((l) => (
                <div key={l.key} className="rounded-xl border border-ink-200 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{l.name} {l.ordered !== undefined && <span className="text-xs text-ink-500">({t("purchases.outstanding")}: {l.ordered})</span>}</p>
                    <div className="flex gap-1">
                      <button onClick={() => setLines((ls) => { const i = ls.findIndex((x) => x.key === l.key); const c = { ...l, key: k(), batchNumber: "", expiryDate: "", quantity: 0 }; return [...ls.slice(0, i + 1), c, ...ls.slice(i + 1)]; })} className="rounded p-1 text-ink-400 hover:text-brand-700" title={t("purchases.split_batch")} aria-label={t("purchases.split_batch")}><Copy className="h-4 w-4" /></button>
                      <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="rounded p-1 text-ink-400 hover:text-red-600" aria-label={t("common.remove")}><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
                    <Field label={t("col.batch")} required><Input value={l.batchNumber} onChange={(e) => set(l.key, { batchNumber: e.target.value })} dir="ltr" /></Field>
                    <Field label={t("col.expiry")} required><Input type="date" value={l.expiryDate} onChange={(e) => set(l.key, { expiryDate: e.target.value })} /></Field>
                    <Field label={t("purchases.accepted_qty")}><Input type="number" min={0} value={l.quantity} onChange={(e) => set(l.key, { quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></Field>
                    <Field label={t("col.damaged")}><Input type="number" min={0} value={l.damagedQuantity} onChange={(e) => set(l.key, { damagedQuantity: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></Field>
                    <Field label={t("purchases.actual_cost")}><Input type="number" min={0} step="0.0001" value={l.unitCost} onChange={(e) => set(l.key, { unitCost: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                    <Field label={t("purchases.new_selling_price")} hint={t("common.optional")}><Input type="number" min={0} step="0.01" value={l.sellingPrice} onChange={(e) => set(l.key, { sellingPrice: e.target.value })} disabled={!can("medicines.price")} /></Field>
                    <Field label={t("purchases.discrepancy")}><Input value={l.discrepancyNote} onChange={(e) => set(l.key, { discrepancyNote: e.target.value })} /></Field>
                  </div>
                </div>
              ))}
              {!lines.length && <p className="py-8 text-center text-sm text-ink-400">{t("po.no_items")}</p>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t("purchases.invoice")} />
          <CardBody className="space-y-4">
            <Field label={t("col.supplier")} required><Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} disabled={!!poId}><option value="">{t("common.select")}</option>{lookups.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label={t("col.supplier_invoice")}><Input value={invoice} onChange={(e) => setInvoice(e.target.value)} dir="ltr" /></Field>
            <Field label={t("purchases.paid_now")} hint={`${t("col.total")}: ${money(total)}`}><Input type="number" min={0} step="0.01" value={paid} onChange={(e) => setPaid(e.target.value)} disabled={!can("suppliers.pay")} /></Field>
            {Number(paid) > 0 && <Field label={t("col.method")}><Select value={method} onChange={(e) => setMethod(e.target.value)}>{["CASH", "BANK_TRANSFER", "CARD", "WALLET", "OTHER"].map((m) => <option key={m} value={m}>{t(`status.${m}`)}</option>)}</Select></Field>}
            <p className="text-xs text-ink-500">{t("purchases.balance_note", { amount: money(Math.max(0, total - (Number(paid) || 0))) })}</p>
            <Field label={t("col.notes")}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
