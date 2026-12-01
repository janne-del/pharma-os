"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { api } from "@/lib/client/api";
import { Button, Dialog, Field, Input, Textarea, Alert, useToast } from "@/components/ui";

type Row = { id: string; name: string; phone: string | null; email: string | null };

export function CustomerForm({ initial, onClose, onSaved }: { initial?: Partial<Row> & { notes?: string | null }; onClose: () => void; onSaved: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ name: initial?.name ?? "", phone: initial?.phone ?? "", email: initial?.email ?? "", notes: initial?.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api(initial?.id ? `/api/customers/${initial.id}` : "/api/customers", { method: initial?.id ? "PATCH" : "POST", body: f }); toast.success(t("common.saved")); onSaved(); } catch (e) { toast.error(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={initial?.id ? t("customers.edit") : t("customers.new")} footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} disabled={!f.name.trim()} onClick={save}>{t("common.save")}</Button></>}>
      <div className="space-y-4">
        <Field label={t("col.name")} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={t("col.phone")}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" /></Field>
        <Field label={t("col.email")}><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" /></Field>
        <Field label={t("col.notes")}><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={500} /></Field>
        <Alert tone="blue">{t("customers.privacy_note")}</Alert>
      </div>
    </Dialog>
  );
}

