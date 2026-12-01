import { notFound } from "next/navigation";
import { runReport, type Filters } from "@/server/services/reports";
import { AppError } from "@/server/errors";
import { printContext, PrintPage, PrintHeader, Table } from "../../print-kit";

export default async function ReportPrint({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await printContext(["reports.print", "reports.view", "inventory.view", "expiry.view", "suppliers.view"]);
  const { key } = await params;
  const sp = await searchParams;
  const f: Filters = {};
  for (const k of ["from", "to", "employeeId", "supplierId", "categoryId", "medicineId", "method", "status"] as const) if (sp[k]) f[k] = sp[k];
  // Some list pages print a report: grant equivalent view permissions for those keys.
  const extra = { inventory_current: "inventory.view", expiry: "expiry.view", expired: "expiry.view", supplier_balances: "suppliers.view" } as Record<string, string>;
  const perms = [...c.user.permissions, ...(extra[key] && c.user.permissions.includes(extra[key]) ? ["reports.view"] : [])];
  let r;
  try { r = await runReport(key, f, perms); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const fmt = (type: string, v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    if (type === "money") return c.money(v, false);
    if (type === "int") return c.num(v);
    if (type === "percent") return `${v}%`;
    if (type === "date") return c.date(v, true);
    if (type === "datetime") return c.dateTime(v);
    if (type === "status") { const s = c.t(`status.${v}`); return s.startsWith("status.") ? c.t(`movement.${v}`) : s; }
    return typeof v === "string" && v.startsWith("fin.") ? c.t(v) : String(v);
  };
  return (
    <PrintPage locale={c.locale} title={c.t(`report.${key}`)}>
      <PrintHeader pharmacy={c.pharmacy} settings={c.settings} title={c.t(`report.${key}`)} subtitle={`${c.date(r.range.from)} – ${c.date(r.range.to)}`} />
      <Table head={r.columns.map((col) => c.t(col.label))} rows={r.rows.map((row) => r.columns.map((col) => fmt(col.type, row[col.key])))}
        foot={Object.keys(r.totals).length ? r.columns.map((col, i) => (col.key in r.totals ? fmt(col.type, r.totals[col.key]) : i === 0 ? c.t("col.total") : "")) : undefined} />
      <p className="mt-4 text-[10px] text-gray-500">{c.t("print.generated_by", { user: c.user.displayName, at: c.dateTime(new Date()) })}</p>
    </PrintPage>
  );
}
