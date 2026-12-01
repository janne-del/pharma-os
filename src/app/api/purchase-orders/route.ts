import { Prisma, POStatus } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { poInput, savePO } from "@/server/services/purchasing";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "purchase_orders.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt", "total", "expectedDate"], "createdAt");
  const where: Prisma.PurchaseOrderWhereInput = { branchId: ctx.branchId };
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as POStatus;
  if (ctx.query.get("supplierId")) where.supplierId = ctx.query.get("supplierId")!;
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ number: { contains: q, mode: "insensitive" } }, { supplier: { name: { contains: q, mode: "insensitive" } } }];
  const include = { supplier: { select: { name: true } }, _count: { select: { items: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("purchase_orders.export");
    const all = await prisma.purchaseOrder.findMany({ where, include, orderBy: { createdAt: "desc" } });
    return exportResponse([{ key: "number", label: "col.number" }, { key: "createdAt", label: "col.date", type: "datetime" }, { key: "supplier", label: "col.supplier" }, { key: "status", label: "col.status", type: "status" }, { key: "total", label: "col.total", type: "money" }], all.map((x) => ({ ...x, createdAt: x.createdAt.toISOString(), supplier: x.supplier.name, total: String(x.total) })), format, "purchase-orders", ctx.user.locale as Locale);
  }
  const [rows, total] = await Promise.all([prisma.purchaseOrder.findMany({ where, include, orderBy: p.orderBy, skip: p.skip, take: p.take }), prisma.purchaseOrder.count({ where })]);
  return paged(rows, total, p);
});

export const POST = api({ perm: "purchase_orders.create", schema: poInput }, async (ctx) => savePO(ctx.body, ctx.user, ctx.branchId));
