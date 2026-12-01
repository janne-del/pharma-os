import { Prisma } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { createReceipt, receiptInput } from "@/server/services/purchasing";

export const GET = api({ perm: "purchases.view" }, async (ctx) => {
  const p = paging(ctx.query, ["receivedAt", "totalCost"], "receivedAt");
  const where: Prisma.GoodsReceiptWhereInput = { branchId: ctx.branchId };
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as never;
  if (ctx.query.get("supplierId")) where.supplierId = ctx.query.get("supplierId")!;
  const r = dateRange(ctx.query);
  if (r) where.receivedAt = r;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ number: { contains: q, mode: "insensitive" } }, { supplierInvoiceNo: { contains: q, mode: "insensitive" } }, { supplier: { name: { contains: q, mode: "insensitive" } } }];
  const [rows, total] = await Promise.all([
    prisma.goodsReceipt.findMany({ where, orderBy: p.orderBy, skip: p.skip, take: p.take, include: { supplier: { select: { name: true } }, purchaseOrder: { select: { number: true } }, _count: { select: { items: true } } } }),
    prisma.goodsReceipt.count({ where }),
  ]);
  return paged(rows, total, p);
});
export const POST = api({ perm: "purchases.create", schema: receiptInput }, async (ctx) => createReceipt(ctx.body, ctx.user, ctx.branchId));
