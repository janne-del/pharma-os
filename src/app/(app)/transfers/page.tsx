"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { useList } from "@/lib/client/use-list";
import { api } from "@/lib/client/api";
import { Button, Card, PageHeader, DataTable, Pagination, StatusBadge, Dialog, Field, Select, Textarea, Input, Alert, useToast, useConfirm, type Column } from "@/components/ui";
import { BatchPicker, type BatchLite } from "@/components/forms/batch-actions";

type T = { id: string; number: string; status: string; createdAt: string; createdById: string; fromBranchId: string; toBranchId: string; notes: string | null; fromBranch: { name: string; nameAr: string | null }; toBranch: { name: string; nameAr: string | null }; items: { id: string; quantity: number; receivedQuantity: number; medicine: { name: string }; batch: { batchNumber: string } }[] };

export default function TransfersPage() {
  const { t, dateTime, name, can, user, branchId, multiBranch, errorText } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useList<T>("/api/transfers");
  const [open, setOpen] = useState(false);
  const [recv, setRecv] = useState<T | null>(null);
  const act = async (r: T, action: string) => {
    if (action === "receive") return setRecv(r);
    if (!(await confirm({ title: t(`transfers.action_${action}`), danger: action === "cancel" }))) return;
    try { await api(`/api/transfers/${r.id}`, { body: { action } }); toast.success(t("common.saved")); list.reload(); } catch (e) { toast.error(errorText(e)); }
  };
  const cols: Column<T>[] = [
    { key: "n", header: t("col.number"), render: (r) => <span className="font-mono text-xs">{r.number}</span> },
    { key: "d", header: t("col.date"), render: (r) => dateTime(r.createdAt) },
    { key: "f", header: t("transfers.from"), render: (r) => name(r.fromBranch) },
    { key: "to", header: t("transfers.to"), render: (r) => name(r.toBranch) },
    { key: "i", header: t("pos.items"), render: (r) => <div className="text-xs">{r.items.map((i) => <p key={i.id}>{i.medicine.name} <span dir="ltr">({i.batch.batchNumber})</span> × {i.quantity}{r.status.includes("RECEIVED") ? ` → ${i.receivedQuantity}` : ""}</p>)}</div> },
    { key: "s", header: t("col.status"), render: (r) => <StatusBadge status={r.status} /> },
    { key: "a", header: "", align: "end", render: (r) => (
      <div className="flex justify-end gap-1">
        {r.status === "PENDING_APPROVAL" && can("transfers.approve") && (r.createdById !== user.id || user.roleKey === "owner") && <Button size="sm" onClick={() => act(r, "approve")}>{t("common.approve")}</Button>}
        {r.status === "APPROVED" && r.fromBranchId === branchId && can("transfers.manage") && <Button size="sm" onClick={() => act(r, "dispatch")}>{t("transfers.action_dispatch")}</Button>}
        {r.status === "DISPATCHED" && r.toBranchId === branchId && can("transfers.manage") && <Button size="sm" onClick={() => act(r, "receive")}>{t("transfers.action_receive")}</Button>}
        {["PENDING_APPROVAL", "APPROVED"].includes(r.status) && can("transfers.manage") && <Button size="sm" variant="ghost" onClick={() => act(r, "cancel")}>{t("common.cancel")}</Button>}
      </div>
    ) },
  ];
  return (
    <div>
      <PageHeader title={t("nav.transfers")} subtitle={t("transfers.subtitle")} actions={can("transfers.create") && multiBranch && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("transfers.new")}</Button>} />
      {!multiBranch && <Alert tone="amber">{t("errors.multibranch_disabled")}</Alert>}
      <Card className="mt-4">
        <DataTable columns={cols} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} />
        {list.pagination && <Pagination {...list.pagination} />}
      </Card>
      {open && <NewTransfer onClose={() => setOpen(false)} onDone={() => { setOpen(false); list.reload(); }} />}
      {recv && <ReceiveDialog tr={recv} onClose={() => setRecv(null)} onDone={() => { setRecv(null); list.reload(); }} />}
    </div>
  );
}

function NewTransfer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t, name, branchId, errorText } = useApp();
  const toast = useToast();
  const lookups = useApi<{ branches: { id: string; name: string; nameAr: string | null }[] }>("/api/lookups");
  const [to, setTo] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<{ batch: BatchLite; quantity: number }[]>([]);
  const [pick, setPick] = useState<BatchLite | null>(null);
  const save = async () => {
    try { await api("/api/transfers", { body: { toBranchId: to, notes, items: items.map((i) => ({ batchId: i.batch.id, quantity: i.quantity })) } }); toast.success(t("common.saved")); onDone(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={t("transfers.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button disabled={!to || !items.length} onClick={save}>{t("common.submit")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("transfers.to")} required><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t("common.select")}</option>{lookups.data?.branches.filter((b) => b.id !== branchId).map((b) => <option key={b.id} value={b.id}>{name(b)}</option>)}</Select></Field>
        <Field label={t("col.batch")}><BatchPicker value={pick} onChange={(b) => { if (b && !items.some((i) => i.batch.id === b.id)) setItems([...items, { batch: b, quantity: 1 }]); setPick(null); }} /></Field>
        <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
          {items.map((i, k) => <li key={i.batch.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span>{name(i.batch.medicine)} <span dir="ltr" className="text-xs text-ink-500">{i.batch.batchNumber}</span></span><span className="flex items-center gap-2"><Input type="number" min={1} max={i.batch.quantityAvailable} value={i.quantity} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, quantity: Math.min(i.batch.quantityAvailable, Math.max(1, Number(e.target.value) || 1)) } : x)))} className="h-8 w-20" aria-label={t("col.quantity")} /><button onClick={() => setItems(items.filter((_, j) => j !== k))} aria-label={t("common.remove")}><Trash2 className="h-4 w-4 text-ink-400" /></button></span></li>)}
        </ul>
        <Field label={t("col.notes")}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function ReceiveDialog({ tr, onClose, onDone }: { tr: T; onClose: () => void; onDone: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [rec, setRec] = useState<Record<string, { q: number; note: string }>>(Object.fromEntries(tr.items.map((i) => [i.id, { q: i.quantity, note: "" }])));
  const save = async () => {
    try { await api(`/api/transfers/${tr.id}`, { body: { action: "receive", received: tr.items.map((i) => ({ itemId: i.id, receivedQuantity: rec[i.id].q, note: rec[i.id].note || null })) } }); toast.success(t("common.saved")); onDone(); } catch (e) { toast.error(errorText(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={`${t("transfers.action_receive")} · ${tr.number}`} footer={<Button onClick={save}>{t("common.confirm")}</Button>}>
      <div className="space-y-3">{tr.items.map((i) => (
        <div key={i.id} className="grid grid-cols-3 items-center gap-2 text-sm"><span>{i.medicine.name} × {i.quantity}</span><Input type="number" min={0} max={i.quantity} value={rec[i.id].q} onChange={(e) => setRec({ ...rec, [i.id]: { ...rec[i.id], q: Math.min(i.quantity, Math.max(0, Number(e.target.value) || 0)) } })} aria-label={t("col.received")} /><Input placeholder={t("purchases.discrepancy")} value={rec[i.id].note} onChange={(e) => setRec({ ...rec, [i.id]: { ...rec[i.id], note: e.target.value } })} aria-label={t("purchases.discrepancy")} /></div>
      ))}</div>
    </Dialog>
  );
}
