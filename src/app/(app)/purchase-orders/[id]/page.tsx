"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Trash2, Send, Check, X, PackageCheck, Ban, Save, Printer } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api } from "@/lib/client/api";
import { Button, Card, CardHeader, CardBody, PageHeader, Field, Input, Select, Textarea, StatusBadge, KV, Alert, useConfirm, useToast, Skeleton } from "@/components/ui";
import { MedicinePicker } from "@/components/forms/medicine-picker";

type Item = { medicineId: string; name: string; quantity: number; estimatedUnitCost: number; receivedQuantity?: number };
type PO = { id: string; number: string; status: string; supplierId: string; supplier: { name: string }; expectedDate: string | null; notes: string | null; total: string; createdAt: string; createdById: string; createdBy: string; approvedBy: string | null; items: { id: string; medicineId: string; quantity: number; receivedQuantity: number; estimatedUnitCost: string; medicine: { name: string; nameAr: string | null; sku: string; strength: string | null } }[]; receipts: { id: string; number: string; status: string; receivedAt: string; totalCost: string }[] };

export default function POEditor() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const { t, money, num, date, name, can, user, errorText } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const lookups = useApi<{ suppliers: { id: string; name: string }[] }>("/api/lookups");
  const { data: po, reload } = useApi<PO>(isNew ? null : `/api/purchase-orders/${id}`);
  const [supplierId, setSupplierId] = useState("");
  const [expectedDate, setExpected] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!po) return;
    setSupplierId(po.supplierId);
    setExpected(po.expectedDate?.slice(0, 10) ?? "");
    setNotes(po.notes ?? "");
    setItems(po.items.map((i) => ({ medicineId: i.medicineId, name: name(i.medicine), quantity: i.quantity, estimatedUnitCost: Number(i.estimatedUnitCost), receivedQuantity: i.receivedQuantity })));
  }, [po, name]);
  const editable = isNew || po?.status === "DRAFT";
  const total = items.reduce((a, i) => a + i.quantity * i.estimatedUnitCost, 0);
  const save = async () => {
    setBusy(true);
    try {
      const body = { supplierId, expectedDate: expectedDate || null, notes: notes || null, items: items.map(({ medicineId, quantity, estimatedUnitCost }) => ({ medicineId, quantity, estimatedUnitCost })) };
      const r = await api<{ id: string }>(isNew ? "/api/purchase-orders" : `/api/purchase-orders/${id}`, { method: isNew ? "POST" : "PUT", body });
      toast.success(t("common.saved"));
      if (isNew) router.replace(`/purchase-orders/${r.id}`); else reload();
    } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  const act = async (action: string, danger = false) => {
    const c = await confirm({ title: t(`po.action_${action}`), danger, requireReason: action === "reject" || action === "cancel" });
    if (!c) return;
    try { await api(`/api/purchase-orders/${id}`, { body: { action, reason: c.reason || null } }); toast.success(t("common.saved")); reload(); } catch (e) { toast.error(errorText(e)); }
  };
  if (!isNew && !po) return <Skeleton className="h-96" />;
  const canApprove = po && po.status === "PENDING_APPROVAL" && can("purchase_orders.approve") && (po.createdById !== user.id || user.roleKey === "owner");
  return (
    <div>
      <PageHeader title={isNew ? t("po.new") : <span className="flex items-center gap-3">{po!.number} <StatusBadge status={po!.status} /></span>}
        back={<Link href="/purchase-orders" className="mb-2 inline-block text-xs text-ink-500 hover:text-ink-800">← {t("nav.purchase_orders")}</Link>}
        actions={<>
          {po && <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(`/print/purchase-order/${po.id}`, "_blank")}>{t("common.print")}</Button>}
          {editable && can(isNew ? "purchase_orders.create" : "purchase_orders.edit") && <Button variant="secondary" icon={<Save className="h-4 w-4" />} loading={busy} disabled={!supplierId || !items.length} onClick={save}>{t("common.save_draft")}</Button>}
          {po?.status === "DRAFT" && can("purchase_orders.create") && <Button icon={<Send className="h-4 w-4" />} onClick={() => act("submit")}>{t("po.action_submit")}</Button>}
          {canApprove && <><Button variant="success" icon={<Check className="h-4 w-4" />} onClick={() => act("approve")}>{t("common.approve")}</Button><Button variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => act("reject", true)}>{t("common.reject")}</Button></>}
          {po?.status === "APPROVED" && can("purchase_orders.edit") && <Button variant="secondary" icon={<Send className="h-4 w-4" />} onClick={() => act("send")}>{t("po.action_send")}</Button>}
          {po && ["APPROVED", "SENT", "PARTIALLY_RECEIVED"].includes(po.status) && can("purchases.create") && <Button icon={<PackageCheck className="h-4 w-4" />} onClick={() => router.push(`/purchases/new?po=${po.id}`)}>{t("po.receive")}</Button>}
          {po && ["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT"].includes(po.status) && can("purchase_orders.edit") && <Button variant="ghost" icon={<Ban className="h-4 w-4" />} onClick={() => act("cancel", true)}>{t("po.action_cancel")}</Button>}
        </>} />
      {po?.status === "PENDING_APPROVAL" && po.createdById === user.id && user.roleKey !== "owner" && <div className="mb-4"><Alert tone="blue">{t("po.awaiting_other")}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={t("po.items")} subtitle={`${t("col.total")}: ${money(total)}`} />
          <CardBody className="space-y-4">
            {editable && <MedicinePicker onPick={(m) => setItems((x) => x.some((i) => i.medicineId === m.id) ? x : [...x, { medicineId: m.id, name: name(m), quantity: 1, estimatedUnitCost: Number(m.purchasePrice ?? 0) }])} />}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-ink-200 text-xs text-ink-500"><th className="py-2 text-start">{t("col.medicine")}</th><th className="text-end">{t("col.quantity")}</th><th className="text-end">{t("po.est_cost")}</th><th className="text-end">{t("col.total")}</th>{!editable && <th className="text-end">{t("col.received")}</th>}<th /></tr></thead>
                <tbody className="divide-y divide-ink-100">
                  {items.map((i, k) => (
                    <tr key={i.medicineId}>
                      <td className="py-2">{i.name}</td>
                      <td className="text-end">{editable ? <input type="number" min={1} value={i.quantity} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : x)))} className="h-8 w-20 rounded-md border border-ink-200 px-2 text-end" aria-label={t("col.quantity")} /> : num(i.quantity)}</td>
                      <td className="text-end">{editable ? <input type="number" min={0} step="0.01" value={i.estimatedUnitCost} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, estimatedUnitCost: Math.max(0, Number(e.target.value) || 0) } : x)))} className="h-8 w-24 rounded-md border border-ink-200 px-2 text-end" aria-label={t("po.est_cost")} /> : money(i.estimatedUnitCost, false)}</td>
                      <td className="text-end tabular-nums">{money(i.quantity * i.estimatedUnitCost, false)}</td>
                      {!editable && <td className="text-end tabular-nums">{num(i.receivedQuantity ?? 0)}</td>}
                      <td className="text-end">{editable && <button onClick={() => setItems(items.filter((_, j) => j !== k))} className="p-1 text-ink-400 hover:text-red-600" aria-label={t("common.remove")}><Trash2 className="h-4 w-4" /></button>}</td>
                    </tr>
                  ))}
                  {!items.length && <tr><td colSpan={6} className="py-8 text-center text-ink-400">{t("po.no_items")}</td></tr>}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title={t("po.details")} />
            <CardBody className="space-y-4">
              {editable ? (
                <>
                  <Field label={t("col.supplier")} required><Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">{t("common.select")}</option>{lookups.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
                  <Field label={t("col.expected_date")}><Input type="date" value={expectedDate} onChange={(e) => setExpected(e.target.value)} /></Field>
                  <Field label={t("col.notes")}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
                </>
              ) : (
                <KV cols={1} items={[[t("col.supplier"), po!.supplier.name], [t("col.expected_date"), date(po!.expectedDate, true)], [t("col.created"), `${date(po!.createdAt)} · ${po!.createdBy}`], [t("col.approved_by"), po!.approvedBy], [t("col.notes"), po!.notes]]} />
              )}
            </CardBody>
          </Card>
          {po && po.receipts.length > 0 && (
            <Card>
              <CardHeader title={t("po.receipts")} />
              <ul className="divide-y divide-ink-100">{po.receipts.map((r) => <li key={r.id}><Link href={`/purchases/${r.id}`} className="flex justify-between px-5 py-2.5 text-sm hover:bg-ink-50"><span className="font-mono text-xs">{r.number}</span><StatusBadge status={r.status} /><span className="tabular-nums">{money(r.totalCost)}</span></Link></li>)}</ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
