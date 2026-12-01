import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { addDays, startOfToday } from "@/server/services/inventory";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

/** window = expired | <days> | custom (from/to) */
export const GET = api({ perm: "expiry.view" }, async (ctx) => {
  const p = paging(ctx.query, ["expiryDate"], "expiryDate");
  const today = startOfToday();
  const w = ctx.query.get("window") ?? "90";
  const where: Prisma.BatchWhereInput = { branchId: ctx.branchId, quantityAvailable: { gt: 0 } };
  if (w === "expired") where.expiryDate = { lte: today };
  else if (w === "custom") where.expiryDate = { gte: ctx.query.get("from") ? new Date(ctx.query.get("from")!) : today, lte: ctx.query.get("to") ? new Date(ctx.query.get("to")!) : addDays(today, 365) };
  else where.expiryDate = { gt: today, lte: addDays(today, Math.max(1, Number(w) || 90)) };
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as never;
  const showCost = ctx.can("inventory.view_cost");
  const map = (b: Prisma.BatchGetPayload<{ include: { medicine: { select: { name: true; nameAr: true; strength: true } }; supplier: { select: { id: true; name: true } } } }>) => ({
    ...b, purchasePrice: showCost ? b.purchasePrice : null,
    daysRemaining: Math.ceil((b.expiryDate.getTime() - today.getTime()) / 86400_000),
    stockValue: showCost ? (Number(b.purchasePrice) * b.quantityAvailable).toFixed(2) : null,
  });
  const include = { medicine: { select: { name: true, nameAr: true, strength: true } }, supplier: { select: { id: true, name: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("expiry.export");
    const all = (await prisma.batch.findMany({ where, include, orderBy: { expiryDate: "asc" }, take: 20000 })).map(map);
    const cols = [{ key: "medicine", label: "col.medicine" }, { key: "batchNumber", label: "col.batch" }, { key: "quantityAvailable", label: "col.quantity" }, { key: "expiryDate", label: "col.expiry", type: "date" }, { key: "daysRemaining", label: "col.days_left" }, { key: "status", label: "col.status", type: "status" }, ...(showCost ? [{ key: "stockValue", label: "col.cost_value", type: "money" }] : [])];
    return exportResponse(cols, all.map((r) => ({ ...r, medicine: r.medicine.name, expiryDate: r.expiryDate.toISOString() })), format, "expiry", ctx.user.locale as Locale);
  }
  const [rows, total, agg] = await Promise.all([
    prisma.batch.findMany({ where, include, orderBy: { expiryDate: "asc" }, skip: p.skip, take: p.take }),
    prisma.batch.count({ where }),
    prisma.$queryRaw<{ units: bigint; value: Prisma.Decimal }[]>`SELECT COALESCE(SUM("quantityAvailable"),0) AS units, COALESCE(SUM("quantityAvailable" * "purchasePrice"),0) AS value FROM "Batch" WHERE "branchId" = ${ctx.branchId} AND "quantityAvailable" > 0 AND "expiryDate" <= ${today}`,
  ]);
  return { ...paged(rows.map(map), total, p), expiredSummary: { units: Number(agg[0].units), value: showCost ? String(agg[0].value) : null } };
});
