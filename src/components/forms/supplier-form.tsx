"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { api } from "@/lib/client/api";
import { Button, Dialog, Field, FormGrid, Input, Textarea, useToast } from "@/components/ui";

export function SupplierForm({ initial, onClose, onSaved }: { initial?: Record<string, unknown> & { id?: string }; onClose: () => void; onSaved: (s: { id: string }) => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const keys = ["name", "companyName", "contactPerson", "phone", "email", "address", "notes", "paymentTermsDays"] as const;
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(keys.map((k) => [k, initial?.[k] === null || initial?.[k] === undefined ? (k === "paymentTermsDays" ? "30" : "") : String(initial[k])])));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const s = await api<{ id: string }>(initial?.id ? `/api/suppliers/${initial.id}` : "/api/suppliers", { method: initial?.id ? "PATCH" : "POST", body: f }); toast.success(t("common.saved")); onSaved(s); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  const inp = (k: string, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <Field label={label} required={k === "name"}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></Field>;
  return (
    <Dialog open onClose={onClose} size="lg" title={initial?.id ? t("suppliers.edit") : t("suppliers.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!f.name.trim()} onClick={save}>{t("common.save")}</Button></>}>
      <FormGrid>
        {inp("name", t("col.name"))}{inp("companyName", t("col.company"))}{inp("contactPerson", t("col.contact"))}{inp("phone", t("col.phone"), { dir: "ltr" })}
        {inp("email", t("col.email"), { type: "email", dir: "ltr" })}{inp("paymentTermsDays", t("col.payment_terms"), { type: "number", min: 0 })}
        <Field label={t("col.address")} className="sm:col-span-2"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label={t("col.notes")} className="sm:col-span-2"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </FormGrid>
    </Dialog>
  );
}

export function SupplierPaymentDialog({ supplierId, balance, onClose, onDone }: { supplierId: string; balance: string; onClose: () => void; onDone: () => void }) {
  const { t, errorText, money } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ amount: "", method: "BANK_TRANSFER", reference: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api(`/api/suppliers/${supplierId}/payments`, { body: { ...f, amount: Number(f.amount) } }); toast.success(t("common.saved")); onDone(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={t("suppliers.record_payment")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!(Number(f.amount) > 0)} onClick={save}>{t("common.save")}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-600">{t("suppliers.outstanding")}: <b>{money(balance)}</b></p>
        <Field label={t("col.amount")} required><Input type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={t("col.method")}><select className="h-10 w-full rounded-lg border border-ink-200 px-3 text-sm" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{["BANK_TRANSFER", "CASH", "CARD", "WALLET", "OTHER"].map((m) => <option key={m} value={m}>{t(`status.${m}`)}</option>)}</select></Field>
        {f.method === "CASH" && <p className="text-xs text-amber-700">{t("suppliers.cash_note")}</p>}
        <Field label={t("col.reference")}><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label={t("col.notes")}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}
