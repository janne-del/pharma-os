import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { translator, type Locale } from "@/i18n";

export type ExportCol = { key: string; label: string; type?: string };

function cell(v: unknown, type: string | undefined, t: (k: string) => string) {
  if (v === null || v === undefined) return "";
  if (type === "status") return t(`status.${v}`);
  if (type === "money" || type === "percent") return Number(v);
  if (type === "date" && typeof v === "string") return v.slice(0, 10);
  if (type === "datetime" && typeof v === "string") return v.replace("T", " ").slice(0, 16);
  if (typeof v === "string" && v.startsWith("fin.")) return t(v);
  return v as string | number;
}

/** Builds a CSV (UTF-8 BOM for Excel/Arabic) or XLSX download from report-like data. */
export async function exportResponse(cols: ExportCol[], rows: Record<string, unknown>[], format: "csv" | "xlsx", name: string, locale: Locale) {
  const t = translator(locale);
  const headers = cols.map((c) => t(c.label));
  const data = rows.map((r) => cols.map((c) => cell(r[c.key], c.type, t)));
  const safe = name.replace(/[^a-z0-9_-]/gi, "_");
  if (format === "csv") {
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      // Neutralise spreadsheet formula injection.
      const g = /^[=+\-@]/.test(s) && isNaN(Number(s)) ? `'${s}` : s;
      return /[",\n]/.test(g) ? `"${g.replace(/"/g, '""')}"` : g;
    };
    const csv = "﻿" + [headers, ...data].map((r) => r.map(esc).join(",")).join("\r\n");
    return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${safe}.csv"` } });
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "PHARMA OS";
  const ws = wb.addWorksheet(safe.slice(0, 30), { views: [{ rightToLeft: locale === "ar", state: "frozen", ySplit: 1 }] });
  ws.addRow(headers).font = { bold: true };
  data.forEach((r) => ws.addRow(r.map((v) => (typeof v === "string" && /^[=+\-@]/.test(v) && isNaN(Number(v)) ? `'${v}` : v))));
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.min(40, Math.max(12, headers[i].length + 4));
    if (c.type === "money") col.numFmt = "#,##0.00";
  });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buf), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${safe}.xlsx"` },
  });
}
