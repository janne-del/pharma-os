"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { api, ApiError } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { Button, Dialog, Field, Select, Textarea, Alert, useToast, useApprover } from "@/components/ui";

export type SaleFull = {
  id: string; invoiceNumber: string; status: string; createdAt: string; subtotal: string; discountTotal: string; total: string; changeDue: string; costTotal: string | null; discountReason: string | null; voidReason: string | null;
  cashier: { displayName: string }; customer: { name: string; phone: string | null } | null;
  items: { id: string; quantity: number; returnedQuantity: number; unitPrice: string; discount: string; lineTotal: string; prescriptionRef: string | null; medicine: { name: string; nameAr: string | null }; batch: { batchNumber: string; expiryDate: string } }[];
  payments: { id: string; method: string; amount: string; reference: string | null }[];
  returns: { id: string; number: string; refundAmount: string; createdAt: string }[];
};

export function ReturnDialog({ sale, onClose, onDone }: { sale: SaleFull; onClose: () => void; onDone: () => void }) {
  const { t, money, name, errorText } = useApp();
  const toast = useToast();
  const approverPrompt = useApprover();
  const lookups = useApi<{ paymentMethods: string[] }>("/api/lookups");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [cond, setCond] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState(sale.payments[0]?.method ?? "CASH");
  const [busy, setBusy] = useState(false);
  const items = sale.items.filter((i) => i.quantity > i.returnedQuantity);
  const refund = items.reduce((a, i) => a + (Number(i.lineTotal) / i.quantity) * (qty[i.id] ?? 0), 0);
  const submit = async () => {
    setBusy(true);
    const body = { saleId: sale.id, reason, refundMethod: method, items: items.filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ saleItemId: i.id, quantity: qty[i.id], condition: cond[i.id] ?? "SALEABLE" })) };
    let approver = null;
    try {
      for (let k = 0; k < 3; k++) {
        try {
          const r = await api<{ number: string; refundAmount: string }>("/api/returns", { body: { ...body, approver } });
          toast.success(t("returns.done", { n: r.number, amount: money(r.refundAmount) }));
          onDone();
          return;
        } catch (e) {
          if (e instanceof ApiError && e.code.startsWith("approval_")) {
            if (e.code !== "approval_required") toast.error(errorText(e));
            approver = await approverPrompt({ message: t("returns.approval_msg") });
            if (!approver) return;
            continue;
          }
          throw e;
        }
      }
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={`${t("returns.new")} · ${sale.invoiceNumber}`}
      footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={refund <= 0 || reason.trim().length < 3} onClick={submit}>{t("returns.confirm", { amount: money(refund) })}</Button></>}>
      <div className="space-y-4">
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-ink-500"><th className="py-2 text-start">{t("col.medicine")}</th><th className="text-end">{t("returns.returnable")}</th><th className="text-end">{t("returns.qty")}</th><th className="text-start ps-3">{t("returns.condition")}</th></tr></thead>
          <tbody className="divide-y divide-ink-100">
            {items.map((i) => (
              <tr key={i.id}>
                <td className="py-2">{name(i.medicine)}<p className="text-xs text-ink-500" dir="ltr">{i.batch.batchNumber}</p></td>
                <td className="text-end tabular-nums">{i.quantity - i.returnedQuantity}</td>
                <td className="text-end"><input type="number" min={0} max={i.quantity - i.returnedQuantity} value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Math.min(i.quantity - i.returnedQuantity, Math.max(0, Math.floor(Number(e.target.value) || 0))) })} className="h-8 w-16 rounded-md border border-ink-200 px-2 text-end tabular-nums" aria-label={t("returns.qty")} /></td>
                <td className="ps-3"><Select value={cond[i.id] ?? "SALEABLE"} onChange={(e) => setCond({ ...cond, [i.id]: e.target.value })} className="h-8 text-xs">{["SALEABLE", "OPENED", "DAMAGED", "EXPIRED"].map((c) => <option key={c} value={c}>{t(`condition.${c}`)}</option>)}</Select></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Alert tone="blue">{t("returns.restock_note")}</Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("returns.refund_method")}><Select value={method} onChange={(e) => setMethod(e.target.value)}>{(lookups.data?.paymentMethods ?? ["CASH"]).map((m) => <option key={m} value={m}>{t(`status.${m}`)}</option>)}</Select></Field>
          <Field label={t("returns.refund_amount")}><p className="flex h-10 items-center text-lg font-semibold tabular-nums">{money(refund)}</p></Field>
        </div>
        <Field label={t("common.reason")} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
