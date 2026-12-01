import { api } from "@/server/http";
import { runReport, type Filters } from "@/server/services/reports";
import { exportResponse } from "@/server/export";
import { audit } from "@/server/audit";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "reports.view" }, async (ctx) => {
  const f: Filters = {};
  for (const k of ["from", "to", "employeeId", "supplierId", "categoryId", "medicineId", "method", "status"] as const) {
    const v = ctx.query.get(k);
    if (v) f[k] = v;
  }
  const res = await runReport(ctx.params.key, f, ctx.user.permissions);
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("reports.export");
    await audit({ userId: ctx.user.id, action: "REPORT_EXPORT", entityType: "Report", entityId: ctx.params.key, metadata: { format, filters: f, rows: res.rows.length } });
    const totalRow = Object.keys(res.totals).length ? [{ ...Object.fromEntries(res.columns.map((c) => [c.key, ""])), ...res.totals }] : [];
    return exportResponse(res.columns, [...res.rows, ...totalRow], format, `report-${ctx.params.key}`, ctx.user.locale as Locale);
  }
  return res;
});
