"use client";
import clsx from "clsx";
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/client/app-context";
import { Skeleton, EmptyState, ErrorState } from "./feedback";

export type Column<T> = { key: string; header: React.ReactNode; render?: (row: T) => React.ReactNode; sortable?: boolean; align?: "start" | "end" | "center"; className?: string; hidden?: boolean };
export type Sort = { sort: string; dir: "asc" | "desc" };

export function DataTable<T extends object>({ columns, rows, loading, error, onRetry, sort, onSort, onRowClick, empty, rowKey, footer, dense }: {
  columns: Column<T>[]; rows: T[] | null | undefined; loading?: boolean; error?: unknown; onRetry?: () => void; sort?: Sort; onSort?: (s: Sort) => void;
  onRowClick?: (row: T) => void; empty?: React.ReactNode; rowKey?: (row: T, i: number) => string; footer?: React.ReactNode; dense?: boolean;
}) {
  const cols = columns.filter((c) => !c.hidden);
  if (error && !loading) return <ErrorState error={error} onRetry={onRetry} />;
  const alignCls = (a?: string) => (a === "end" ? "text-end" : a === "center" ? "text-center" : "text-start");
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-ink-100 bg-ink-50/60">
            {cols.map((c) => {
              const active = sort?.sort === c.key;
              return (
                <th key={c.key} scope="col" className={clsx("whitespace-nowrap px-4 py-2.5 text-xs font-medium text-ink-500", alignCls(c.align), c.className)}>
                  {c.sortable && onSort ? (
                    <button className="inline-flex items-center gap-1 hover:text-ink-900" onClick={() => onSort({ sort: c.key, dir: active && sort?.dir === "desc" ? "asc" : "desc" })}>
                      {c.header}
                      {active ? (sort?.dir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />) : <ChevronDown className="h-3.5 w-3.5 opacity-30" />}
                    </button>
                  ) : c.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {loading && !rows?.length
            ? Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>{cols.map((c) => <td key={c.key} className="px-4 py-3"><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}</tr>
              ))
            : rows?.map((r, i) => (
                <tr key={rowKey ? rowKey(r, i) : ((r as { id?: string }).id ?? i)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={clsx("transition-colors", onRowClick && "cursor-pointer hover:bg-brand-50/40", loading && "opacity-60")}>
                  {cols.map((c) => (
                    <td key={c.key} className={clsx("px-4 text-ink-800", dense ? "py-2" : "py-3", alignCls(c.align), c.className)}>
                      {c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
        {footer && <tfoot className="border-t-2 border-ink-200 bg-ink-50/60 font-semibold">{footer}</tfoot>}
      </table>
      {!loading && rows && rows.length === 0 && (empty ?? <EmptyState />)}
    </div>
  );
}

export function Pagination({ page, pages, total, onPage, pageSize, onPageSize }: { page: number; pages: number; total: number; onPage: (p: number) => void; pageSize?: number; onPageSize?: (n: number) => void }) {
  const { t, num, dir } = useApp();
  const Prev = dir === "rtl" ? ChevronRight : ChevronLeft;
  const Next = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 px-4 py-3 text-xs text-ink-500">
      <span>{t("table.total_records", { n: num(total) })}</span>
      <div className="flex items-center gap-2">
        {onPageSize && (
          <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="h-8 rounded-md border border-ink-200 bg-white px-2 text-xs" aria-label={t("table.page_size")}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-md border border-ink-200 bg-white p-1.5 disabled:opacity-40" aria-label={t("table.prev")}><Prev className="h-4 w-4" /></button>
        <span className="tabular-nums">{t("table.page_of", { page: num(page), pages: num(pages) })}</span>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-md border border-ink-200 bg-white p-1.5 disabled:opacity-40" aria-label={t("table.next")}><Next className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: React.ReactNode; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-ink-200" role="tablist">
      {tabs.map((tb) => (
        <button key={tb.key} role="tab" aria-selected={value === tb.key} onClick={() => onChange(tb.key)} className={clsx("-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors", value === tb.key ? "border-brand-700 text-brand-800" : "border-transparent text-ink-500 hover:text-ink-800")}>
          {tb.label}
          {tb.count !== undefined && tb.count > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{tb.count}</span>}
        </button>
      ))}
    </div>
  );
}
