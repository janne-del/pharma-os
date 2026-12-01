"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi, useDebounced } from "@/lib/client/hooks";
import { api, qs } from "@/lib/client/api";
import { Button, Dialog, Field, Input, Select, Textarea, Alert, useToast, StatusBadge } from "@/components/ui";

export type BatchLite = { id: string; batchNumber: string; expiryDate: string; quantityAvailable: number; status: string; purchasePrice?: string | null; medicine: { name: string; nameAr?: string | null }; supplier?: { id?: string; name: string } | null };

/** Search-and-pick a batch (by medicine name, barcode or batch number). */
export function BatchPicker({ value, onChange }: { value: BatchLite | null; onChange: (b: BatchLite | null) => void }) {
  const { t, date, name } = useApp();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 250);
  const { data } = useApi<{ rows: BatchLite[] }>(dq ? `/api/batches${qs({ q: dq, pageSize: 15, inStock: "0" })}` : null, [dq]);
  if (value) return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50/50 px-3 py-2 text-sm">
      <div><p className="font-medium">{name(value.medicine)}</p><p className="text-xs text-ink-500"><span dir="ltr">{value.batchNumber}</span> · {date(value.expiryDate, true)} · {t("col.available")}: {value.quantityAvailable}</p></div>
      <Button size="sm" variant="ghost" onClick={() => onChange(null)}>{t("common.change")}</Button>
    </div>
  );
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("batches.search")} aria-label={t("batches.search")} autoFocus />
      {data && (
        <ul className="max-h-56 divide-y divide-ink-100 overflow-y-auto rounded-lg border border-ink-200">
          {data.rows.length === 0 && <li className="px-3 py-2 text-sm text-ink-500">{t("common.no_data")}</li>}
          {data.rows.map((b) => (
            <li key={b.id}><button type="button" onClick={() => onChange(b)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm hover:bg-ink-50">
              <span><span className="font-medium">{name(b.medicine)}</span> <span className="text-xs text-ink-500" dir="ltr">{b.batchNumber}</span></span>
              <span className="flex items-center gap-2 text-xs text-ink-500">{date(b.expiryDate, true)} · {b.quantityAvailable} <StatusBadge status={b.status} /></span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AdjustmentDialog({ batch, defaultType, onClose, onDone }: { batch?: BatchLite | null; defaultType?: string; onClose: () => void; onDone: () => void }) {
  const { t, errorText, can } = useApp();
  const toast = useToast();
  const [b, setB] = useState<BatchLite | null>(batch ?? null);
  const [type, setType] = useState(defaultType ?? "DECREASE");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!b) return;
    setBusy(true);
    try {
      const r = await api<{ status: string; number: string }>("/api/adjustments", { body: { batchId: b.id, type, quantity: Number(qty), reason } });
      toast.success(r.status === "PENDING" ? t("adjustments.submitted_pending", { n: r.number }) : t("adjustments.applied", { n: r.number }));
      onDone();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={t("adjustments.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!b || !qty || reason.trim().length < 3} onClick={submit}>{t("common.submit")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.batch")} required><BatchPicker value={b} onChange={setB} /></Field>
        <Field label={t("col.type")} required>
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {["DECREASE", "INCREASE", "DAMAGE", "EXPIRED", "MISSING", "CORRECTION"].map((x) => <option key={x} value={x}>{t(`adjtype.${x}`)}</option>)}
          </Select>
        </Field>
        <Field label={type === "CORRECTION" ? t("adjustments.counted_qty") : t("col.quantity")} required hint={type === "CORRECTION" && b ? t("adjustments.current_qty", { n: b.quantityAvailable }) : undefined}>
          <Input type="number" min={0} value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label={t("common.reason")} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
        {!can("adjustments.approve") && <Alert tone="blue">{t("adjustments.approval_note")}</Alert>}
      </div>
    </Dialog>
  );
}

export function BatchStatusDialog({ batch, onClose, onDone }: { batch: BatchLite & { location?: string | null; notes?: string | null }; onClose: () => void; onDone: () => void }) {
  const { t, errorText, can } = useApp();
  const toast = useToast();
  const [status, setStatus] = useState(batch.status);
  const [location, setLocation] = useState(batch.location ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/batches/${batch.id}`, { method: "PATCH", body: { status, location: location || null, reason } });
      toast.success(t("common.saved"));
      onDone();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={t("batches.manage")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={reason.trim().length < 3} onClick={submit}>{t("common.save")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.status")}>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} disabled={!can(["batches.manage", "expiry.manage"])}>
            {["ACTIVE", "QUARANTINED", "DAMAGED", "RECALLED", "EXPIRED"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("col.location")}><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>
        <Field label={t("common.reason")} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Alert tone="blue">{t("batches.status_note")}</Alert>
      </div>
    </Dialog>
  );
}

export function SupplierReturnDialog({ batch, onClose, onDone }: { batch: BatchLite; onClose: () => void; onDone: () => void }) {
  const { t, errorText, money, name } = useApp();
  const toast = useToast();
  const [qty, setQty] = useState(String(batch.quantityAvailable));
  const [reason, setReason] = useState("");
  const [credit, setCredit] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api<{ number: string; credit: string }>("/api/supplier-returns", { body: { batchId: batch.id, quantity: Number(qty), reason, creditAmount: credit === "" ? null : Number(credit) } });
      toast.success(t("expiry.returned", { n: r.number, credit: money(r.credit) }));
      onDone();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={t("expiry.return_to_supplier")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!Number(qty) || reason.trim().length < 3} onClick={submit}>{t("common.confirm")}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm">{name(batch.medicine)} · <span dir="ltr">{batch.batchNumber}</span> · {batch.supplier?.name ?? "—"}</p>
        <Field label={t("col.quantity")} required hint={`${t("col.available")}: ${batch.quantityAvailable}`}><Input type="number" min={1} max={batch.quantityAvailable} value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label={t("expiry.credit_amount")} hint={t("expiry.credit_hint")}><Input type="number" min={0} step="0.01" value={credit} onChange={(e) => setCredit(e.target.value)} /></Field>
        <Field label={t("common.reason")} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}
