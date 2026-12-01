"use client";
import { useState } from "react";
import { useApp } from "@/lib/client/app-context";
import { api } from "@/lib/client/api";
import { Button, Dialog, Alert, useToast } from "@/components/ui";

const COLUMNS = ["sku", "barcode", "name", "nameAr", "genericName", "brandName", "category", "manufacturer", "strength", "dosageForm", "unit", "purchasePrice", "sellingPrice", "taxRate", "minStock", "reorderLevel", "requiresPrescription"];

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

type Result = { total: number; valid: number; errors: { row: number; message: string }[]; created: number };

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { t, errorText } = useApp();
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const onFile = async (file: File) => {
    setRes(null);
    let matrix: string[][] = [];
    if (file.name.toLowerCase().endsWith(".xlsx")) {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      wb.worksheets[0].eachRow((r) => matrix.push((r.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? "" : String(typeof v === "object" && v && "text" in v ? (v as { text: string }).text : v)))));
    } else matrix = parseCsv((await file.text()).replace(/^﻿/, ""));
    const [head, ...body] = matrix;
    const keys = head.map((h) => h.trim());
    setRows(body.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]?.trim() ?? ""]).filter(([, v]) => v !== ""))));
  };
  const run = async (dryRun: boolean) => {
    if (!rows) return;
    setBusy(true);
    try {
      const r = await api<Result>("/api/medicines/import", { body: { rows, dryRun } });
      setRes(r);
      if (!dryRun) toast.success(t("medicines.imported", { n: r.created }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const template = () => {
    const csv = "﻿" + COLUMNS.join(",") + "\r\nMED-001,6221000000001,Paracetamol 500,باراسيتامول,Paracetamol,Panadol,Tablets,GSK,500 mg,Tablet,box,20,30,0,10,20,false\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "medicines-template.csv";
    a.click();
  };
  return (
    <Dialog open onClose={onClose} title={t("medicines.import_title")} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>{t("common.close")}</Button><Button variant="secondary" disabled={!rows || busy} onClick={() => run(true)}>{t("medicines.validate")}</Button><Button disabled={!rows || busy || !res || res.valid === 0 || res.created > 0} loading={busy} onClick={() => run(false)}>{t("medicines.import_now")}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-600">{t("medicines.import_help")}</p>
        <Button variant="outline" size="sm" onClick={template}>{t("medicines.download_template")}</Button>
        <input type="file" accept=".csv,.xlsx" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800" aria-label={t("common.file")} />
        {rows && <p className="text-sm">{t("medicines.rows_read", { n: rows.length })}</p>}
        {res && (
          <Alert tone={res.errors.length ? "amber" : "green"} title={t("medicines.import_result", { valid: res.valid, total: res.total, created: res.created })}>
            {res.errors.length > 0 && <ul className="mt-2 max-h-48 list-disc overflow-y-auto ps-5 text-xs">{res.errors.slice(0, 100).map((e, i) => <li key={i}>{t("medicines.row")} {e.row}: {e.message}</li>)}</ul>}
          </Alert>
        )}
      </div>
    </Dialog>
  );
}
