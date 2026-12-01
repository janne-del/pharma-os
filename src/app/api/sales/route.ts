import { Prisma, SaleStatus } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { createSale, saleInput } from "@/server/services/sales";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "sales.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt", "total", "invoiceNumber"], "createdAt");
  const where: Prisma.SaleWhereInput = { branchId: ctx.branchId };
  // Users without view_all only see their own invoices.
  if (!ctx.can("sales.view_all")) where.cashierId = ctx.user.id;
  else if (ctx.query.get("cashierId")) where.cashierId = ctx.query.get("cashierId")!;
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as SaleStatus;
  if (ctx.query.get("method")) where.payments = { some: { method: ctx.query.get("method") as never } };
  if (ctx.query.get("customerId")) where.customerId = ctx.query.get("customerId")!;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ invoiceNumber: { contains: q, mode: "insensitive" } }, { customer: { phone: q } }, { customer: { name: { contains: q, mode: "insensitive" } } }];
  const include = { cashier: { select: { displayName: true } }, customer: { select: { name: true } }, payments: { select: { method: true, amount: true } }, _count: { select: { items: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("sales.export");
    const all = await prisma.sale.findMany({ where, include, orderBy: { createdAt: "desc" }, take: 50000 });
    const cols = [{ key: "invoiceNumber", label: "col.invoice" }, { key: "createdAt", label: "col.date", type: "datetime" }, { key: "cashier", label: "col.cashier" }, { key: "status", label: "col.status", type: "status" }, { key: "subtotal", label: "col.gross_sales", type: "money" }, { key: "discountTotal", label: "col.discounts", type: "money" }, { key: "total", label: "col.total", type: "money" }];
    return exportResponse(cols, all.map((s) => ({ ...s, createdAt: s.createdAt.toISOString(), cashier: s.cashier.displayName, subtotal: String(s.subtotal), discountTotal: String(s.discountTotal), total: String(s.total) })), format, "sales", ctx.user.locale as Locale);
  }
  const [rows, total, agg] = await Promise.all([
    prisma.sale.findMany({ where, include, orderBy: p.orderBy, skip: p.skip, take: p.take }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({ where: { ...where, status: { not: "VOIDED" } }, _sum: { total: true } }),
  ]);
  return { ...paged(rows.map(({ costTotal: _c, ...s }) => s), total, p), sum: agg._sum.total ?? "0" };
});

export const POST = api({ perm: "sales.create", schema: saleInput }, async (ctx) => {
  const r = await createSale(ctx.body, ctx.user, ctx.branchId, ctx.ip);
  return { ...r.sale, duplicate: r.duplicate };
});
