"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Search, Download, Printer, ChevronDown } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { addDays, ymd } from "@/lib/client/format";
import { downloadUrl } from "@/lib/client/api";
import { Button } from "./button";

export function SearchInput({ value, onChange, placeholder, className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  const { t } = useApp();
  return (
    <div className={clsx("relative", className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <input type="search" autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? t("common.search")} className="h-10 w-full rounded-lg border border-ink-200 bg-white ps-9 pe-3 text-sm shadow-sm placeholder:text-ink-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20" />
    </div>
  );
}

export type Range = { from: string; to: string; preset: string };
export function presetRange(p: string): Range {
  const today = new Date();
  const r = (from: Date, to: Date) => ({ from: ymd(from), to: ymd(to), preset: p });
  switch (p) {
    case "today": return r(today, today);
    case "yesterday": return r(addDays(today, -1), addDays(today, -1));
    case "7d": return r(addDays(today, -6), today);
    case "this_month": return r(new Date(today.getFullYear(), today.getMonth(), 1), today);
    case "last_month": return r(new Date(today.getFullYear(), today.getMonth() - 1, 1), new Date(today.getFullYear(), today.getMonth(), 0));
    case "90d": return r(addDays(today, -89), today);
    case "this_year": return r(new Date(today.getFullYear(), 0, 1), today);
    default: return r(addDays(today, -29), today);
  }
}

export function DateRangeFilter({ value, onChange, presets = ["today", "yesterday", "7d", "30d", "this_month", "last_month"] }: { value: Range; onChange: (r: Range) => void; presets?: string[] }) {
  const { t } = useApp();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap rounded-lg border border-ink-200 bg-white p-0.5 shadow-sm">
        {presets.map((p) => (
          <button key={p} onClick={() => onChange(presetRange(p))} className={clsx("rounded-md px-2.5 py-1.5 text-xs font-medium", value.preset === p ? "bg-brand-700 text-white" : "text-ink-600 hover:bg-ink-100")}>{t(`range.${p}`)}</button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <input type="date" aria-label={t("common.from")} value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value, preset: "custom" })} className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-xs shadow-sm" />
        <span className="text-ink-400">–</span>
        <input type="date" aria-label={t("common.to")} value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value, preset: "custom" })} className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-xs shadow-sm" />
      </div>
    </div>
  );
}

/** Export menu: server-side CSV/Excel generation; print opens a print-optimised view. */
export function ExportMenu({ url, printHref, perm }: { url: string; printHref?: string; perm?: string }) {
  const { t, can } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  if (perm && !can(perm)) return printHref ? <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.open(printHref, "_blank")}>{t("common.print")}</Button> : null;
  return (
    <div className="relative" ref={ref}>
      <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => setOpen(!open)}>{t("common.export")}<ChevronDown className="h-3.5 w-3.5" /></Button>
      {open && (
        <div className="absolute end-0 z-30 mt-1 w-48 overflow-hidden rounded-lg border border-ink-200 bg-white py-1 shadow-pop">
          <button className="block w-full px-3 py-2 text-start text-sm hover:bg-ink-50" onClick={() => { downloadUrl(url, "xlsx"); setOpen(false); }}>{t("common.export_excel")}</button>
          <button className="block w-full px-3 py-2 text-start text-sm hover:bg-ink-50" onClick={() => { downloadUrl(url, "csv"); setOpen(false); }}>{t("common.export_csv")}</button>
          {printHref && <button className="block w-full px-3 py-2 text-start text-sm hover:bg-ink-50" onClick={() => { window.open(printHref, "_blank"); setOpen(false); }}>{t("common.print_pdf")}</button>}
        </div>
      )}
    </div>
  );
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3">{children}</div>;
}
