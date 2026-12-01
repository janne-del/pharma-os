"use client";
import { useState } from "react";
import { Printer, Ban, Undo2 } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Drawer, KV, StatusBadge, useConfirm, useToast, Badge, Skeleton } from "@/components/ui";
import { ReturnDialog, type SaleFull } from "./return-dialog";

export function SaleDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: () => void }) {
  const { t, money, num, dateTime, date, name, can, errorText } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const { data: s, reload } = useApi<SaleFull>(`/api/sales/${id}`);
  const [ret, setRet] = useState(false);
  const voidSale = async () => {
    const c = await confirm({ title: t("sales.void"), message: t("sales.void_msg"), danger: true, requireReason: true, confirmText: t("sales.void") });
    if (!c) return;
    try { await api(`/api/sales/${id}/void`, { body: { reason: c.reason } }); toast.success(t("sales.voided")); reload(); onChanged?.(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Drawer open onClose={onClose} width="lg" title={s ? `${t("col.invoice")} ${s.invoiceNumber}` : t("common.loading")}
      footer={s && <>
        {can("sales.void") && s.status === "COMPLETED" && <Button variant="danger" icon={<Ban className="h-4 w-4" />} onClick={voidSale}>{t("sales.void")}</Button>}
        {can("returns.create") && ["COMPLETED", "PARTIALLY_RETURNED"].includes(s.status) && <Button variant="secondary" icon={<Undo2 className="h-4 w-4" />} onClick={() => setRet(true)}>{t("returns.new")}</Button>}
        {can("sales.print") && <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${id}?format=a4`, "_blank")}>{t("pos.print_a4")}</Button>}
        {can("sales.print") && <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/invoice/${id}`, "_blank")}>{t("pos.print_receipt")}</Button>}
      </>}>
      {!s ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          <KV items={[
            [t("col.status"), <StatusBadge key="s" status={s.status} />], [t("col.date"), dateTime(s.createdAt)], [t("col.cashier"), s.cashier.displayName],
            [t("pos.customer"), s.customer ? `${s.customer.name}${s.customer.phone ? ` · ${s.customer.phone}` : ""}` : "—"],
            ...(s.discountReason ? [[t("pos.discount_reason"), s.discountReason] as [string, string]] : []),
            ...(s.voidReason ? [[t("sales.void_reason"), s.voidReason] as [string, string]] : []),
          ]} />
          <table className="w-full text-sm">
            <thead><tr className="border-b border-ink-200 text-xs text-ink-500"><th className="py-2 text-start">{t("col.medicine")}</th><th className="text-start">{t("col.batch")}</th><th className="text-end">{t("col.quantity")}</th><th className="text-end">{t("col.price")}</th><th className="text-end">{t("pos.discount")}</th><th className="text-end">{t("col.total")}</th></tr></thead>
            <tbody className="divide-y divide-ink-100">
              {s.items.map((i) => (
                <tr key={i.id}>
                  <td className="py-2">{name(i.medicine)}{i.prescriptionRef && <p className="text-xs text-violet-700">Rx: {i.prescriptionRef}</p>}</td>
                  <td className="text-xs" dir="ltr">{i.batch.batchNumber}<br /><span className="text-ink-400">{date(i.batch.expiryDate, true)}</span></td>
                  <td className="text-end tabular-nums">{num(i.quantity)}{i.returnedQuantity > 0 && <Badge tone="violet" className="ms-1">-{i.returnedQuantity}</Badge>}</td>
                  <td className="text-end tabular-nums">{money(i.unitPrice, false)}</td>
                  <td className="text-end tabular-nums">{Number(i.discount) ? money(i.discount, false) : "—"}</td>
                  <td className="text-end tabular-nums font-medium">{money(i.lineTotal, false)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ms-auto max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span>{t("pos.subtotal")}</span><span className="tabular-nums">{money(s.subtotal)}</span></div>
            {Number(s.discountTotal) > 0 && <div className="flex justify-between text-red-700"><span>{t("pos.discount")}</span><span className="tabular-nums">-{money(s.discountTotal)}</span></div>}
            <div className="flex justify-between border-t border-ink-200 pt-1 text-base font-semibold"><span>{t("pos.total")}</span><span className="tabular-nums">{money(s.total)}</span></div>
            {s.payments.map((p) => <div key={p.id} className="flex justify-between text-ink-600"><span>{t(`status.${p.method}`)}{p.reference ? ` (${p.reference})` : ""}</span><span className="tabular-nums">{money(p.amount)}</span></div>)}
            {Number(s.changeDue) > 0 && <div className="flex justify-between text-ink-600"><span>{t("pos.change_due")}</span><span className="tabular-nums">{money(s.changeDue)}</span></div>}
            {s.costTotal !== null && <div className="flex justify-between text-xs text-ink-400"><span>{t("fin.cogs")}</span><span className="tabular-nums">{money(s.costTotal)}</span></div>}
          </div>
          {s.returns.length > 0 && (
            <div>
              <h4 className="mb-2 text-sm font-semibold">{t("nav.returns")}</h4>
              <ul className="space-y-1 text-sm">{s.returns.map((r) => <li key={r.id} className="flex justify-between"><span className="font-mono text-xs">{r.number} · {dateTime(r.createdAt)}</span><span className="tabular-nums text-red-700">-{money(r.refundAmount)}</span></li>)}</ul>
            </div>
          )}
        </div>
      )}
      {s && ret && <ReturnDialog sale={s} onClose={() => setRet(false)} onDone={() => { setRet(false); reload(); onChanged?.(); }} />}
    </Drawer>
  );
}
