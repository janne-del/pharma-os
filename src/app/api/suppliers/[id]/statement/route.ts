import { api, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { D, ZERO } from "@/lib/money";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

/** Running-balance statement from the supplier ledger. */
export const GET = api({ perm: "suppliers.view" }, async (ctx) => {
  const r = dateRange(ctx.query);
  const opening = r?.gte ? (await prisma.supplierTransaction.aggregate({ where: { supplierId: ctx.params.id, date: { lt: r.gte } }, _sum: { amount: true } }))._sum.amount ?? ZERO : ZERO;
  const txns = await prisma.supplierTransaction.findMany({ where: { supplierId: ctx.params.id, ...(r ? { date: r } : {}) }, orderBy: { date: "asc" } });
  let bal = D(opening);
  const rows = txns.map((t) => {
    bal = bal.plus(t.amount);
    return { id: t.id, date: t.date.toISOString(), type: t.type, reference: t.reference, method: t.method, notes: t.notes, debit: D(t.amount).greaterThan(0) ? D(t.amount).toFixed(2) : "", credit: D(t.amount).lessThan(0) ? D(t.amount).negated().toFixed(2) : "", balance: bal.toFixed(2) };
  });
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("suppliers.export");
    return exportResponse([{ key: "date", label: "col.date", type: "datetime" }, { key: "type", label: "col.type", type: "status" }, { key: "reference", label: "col.reference" }, { key: "debit", label: "col.debit", type: "money" }, { key: "credit", label: "col.credit", type: "money" }, { key: "balance", label: "col.balance", type: "money" }], rows, format, "supplier-statement", ctx.user.locale as Locale);
  }
  return { opening: D(opening).toFixed(2), closing: bal.toFixed(2), rows };
});
