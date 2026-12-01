"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { useApi } from "@/lib/client/hooks";
import { api, ApiError } from "@/lib/client/api";
import { Button, Drawer, Field, FormGrid, Input, Select, Textarea, Checkbox, Alert, useToast } from "@/components/ui";

export type MedicineDTO = Record<string, unknown> & { id?: string };

const empty = { sku: "", barcode: "", name: "", nameAr: "", brandName: "", genericName: "", categoryId: "", manufacturerId: "", strength: "", dosageForm: "", packageDescription: "", unit: "box", purchasePrice: "", sellingPrice: "", taxRate: "0", minStock: "0", maxStock: "", reorderLevel: "0", storageNotes: "", requiresPrescription: false, isControlled: false, priceChangeReason: "" };

export function MedicineForm({ initial, onClose, onSaved }: { initial?: MedicineDTO | null; onClose: () => void; onSaved: (m: MedicineDTO) => void }) {
  const { t, name, can, errorText } = useApp();
  const toast = useToast();
  const lookups = useApi<{ categories: { id: string; name: string; nameAr: string }[]; manufacturers: { id: string; name: string }[] }>("/api/lookups");
  const [f, setF] = useState<Record<string, string | boolean>>(() => {
    if (!initial) return { ...empty };
    const o: Record<string, string | boolean> = { ...empty };
    for (const k of Object.keys(empty)) {
      const v = initial[k];
      o[k] = typeof v === "boolean" ? v : v === null || v === undefined ? "" : String(v);
    }
    return o;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const priceChanged = !!initial && (String(initial.sellingPrice) !== String(f.sellingPrice) || (initial.purchasePrice !== null && String(initial.purchasePrice) !== String(f.purchasePrice)));
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const margin = Number(f.sellingPrice) && Number(f.purchasePrice) ? (((Number(f.sellingPrice) - Number(f.purchasePrice)) / Number(f.sellingPrice)) * 100).toFixed(1) : null;
  const canPrice = !initial || can("medicines.price");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setErrors({});
    const body = { ...f, maxStock: f.maxStock === "" ? null : f.maxStock, purchasePrice: f.purchasePrice === "" ? (initial?.purchasePrice ?? 0) : f.purchasePrice };
    try {
      const m = await api<MedicineDTO>(initial?.id ? `/api/medicines/${initial.id}` : "/api/medicines", { method: initial?.id ? "PATCH" : "POST", body });
      toast.success(t("common.saved"));
      onSaved(m);
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(Object.fromEntries(e.fields.map((x) => [x.path, x.message])));
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer open onClose={onClose} width="lg" title={initial?.id ? t("medicines.edit") : t("medicines.new")}
      footer={<><Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button><Button form="med-form" type="submit" loading={busy}>{t("common.save")}</Button></>}>
      <form id="med-form" onSubmit={submit} className="space-y-6">
        {err && <Alert tone="red">{err}</Alert>}
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t("medicines.identity")}</h3>
          <FormGrid>
            <Field label={t("col.name")} required error={errors.name}><Input value={f.name as string} onChange={set("name")} required /></Field>
            <Field label={t("col.name_ar")}><Input value={f.nameAr as string} onChange={set("nameAr")} dir="rtl" /></Field>
            <Field label={t("col.generic")}><Input value={f.genericName as string} onChange={set("genericName")} /></Field>
            <Field label={t("col.brand")}><Input value={f.brandName as string} onChange={set("brandName")} /></Field>
            <Field label={t("col.sku")} required error={errors.sku}><Input value={f.sku as string} onChange={set("sku")} required dir="ltr" /></Field>
            <Field label={t("col.barcode")} error={errors.barcode} hint={t("medicines.barcode_hint")}><Input value={f.barcode as string} onChange={set("barcode")} dir="ltr" /></Field>
            <Field label={t("col.category")} required error={errors.categoryId}>
              <Select value={f.categoryId as string} onChange={set("categoryId")} required>
                <option value="">{t("common.select")}</option>
                {lookups.data?.categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
              </Select>
            </Field>
            <Field label={t("col.manufacturer")}>
              <Select value={f.manufacturerId as string} onChange={set("manufacturerId")}>
                <option value="">—</option>
                {lookups.data?.manufacturers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label={t("col.strength")}><Input value={f.strength as string} onChange={set("strength")} /></Field>
            <Field label={t("col.form")}><Input value={f.dosageForm as string} onChange={set("dosageForm")} list="forms" /></Field>
            <Field label={t("col.package")}><Input value={f.packageDescription as string} onChange={set("packageDescription")} /></Field>
            <Field label={t("col.unit")} required><Input value={f.unit as string} onChange={set("unit")} required /></Field>
          </FormGrid>
          <datalist id="forms">{["Tablet", "Capsule", "Syrup", "Cream", "Ointment", "Injection", "Drops", "Suspension", "Gel", "Spray"].map((x) => <option key={x} value={x} />)}</datalist>
        </section>
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t("medicines.pricing")}</h3>
          {!canPrice && <Alert tone="blue">{t("medicines.price_locked")}</Alert>}
          <FormGrid cols={3}>
            {initial?.purchasePrice !== null && <Field label={t("col.purchase_price")} required error={errors.purchasePrice}><Input type="number" step="0.0001" min={0} value={f.purchasePrice as string} onChange={set("purchasePrice")} disabled={!canPrice} required /></Field>}
            <Field label={t("col.selling_price")} required error={errors.sellingPrice} hint={margin ? `${t("col.margin")}: ${margin}%` : undefined}><Input type="number" step="0.01" min={0} value={f.sellingPrice as string} onChange={set("sellingPrice")} disabled={!canPrice} required /></Field>
            <Field label={t("col.tax_rate")} hint={t("medicines.tax_hint")}><Input type="number" step="0.01" min={0} max={100} value={f.taxRate as string} onChange={set("taxRate")} disabled={!canPrice} /></Field>
          </FormGrid>
          {priceChanged && <Field label={t("medicines.price_reason")} required><Input value={f.priceChangeReason as string} onChange={set("priceChangeReason")} required /></Field>}
        </section>
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-500">{t("medicines.stock_rules")}</h3>
          <FormGrid cols={3}>
            <Field label={t("col.min_stock")}><Input type="number" min={0} value={f.minStock as string} onChange={set("minStock")} /></Field>
            <Field label={t("col.reorder_level")}><Input type="number" min={0} value={f.reorderLevel as string} onChange={set("reorderLevel")} /></Field>
            <Field label={t("col.max_stock")}><Input type="number" min={0} value={f.maxStock as string} onChange={set("maxStock")} /></Field>
          </FormGrid>
          <Field label={t("col.storage_notes")}><Textarea value={f.storageNotes as string} onChange={set("storageNotes")} /></Field>
          <div className="flex flex-wrap gap-6">
            <Checkbox label={t("medicines.requires_rx")} checked={f.requiresPrescription as boolean} onChange={(e) => setF({ ...f, requiresPrescription: e.target.checked })} />
            <Checkbox label={t("medicines.controlled")} checked={f.isControlled as boolean} onChange={(e) => setF({ ...f, isControlled: e.target.checked })} />
          </div>
          <p className="text-xs text-ink-500">{t("medicines.clinical_disclaimer")}</p>
        </section>
      </form>
    </Drawer>
  );
}
