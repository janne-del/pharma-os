import { Prisma, AdjustmentStatus } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { adjustmentInput, createAdjustment } from "@/server/services/adjustments";

export const GET = api({ perm: "adjustments.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt"], "createdAt");
  const where: Prisma.StockAdjustmentWhereInput = { branchId: ctx.branchId };
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as AdjustmentStatus;
  if (ctx.query.get("type")) where.type = ctx.query.get("type") as never;
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  const [rows, total] = await Promise.all([
    prisma.stockAdjustment.findMany({ where, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take, include: { medicine: { select: { name: true, nameAr: true } }, batch: { select: { batchNumber: true, quantityAvailable: true } } } }),
    prisma.stockAdjustment.count({ where }),
  ]);
  const ids = [...new Set(rows.flatMap((r) => [r.requestedById, r.approvedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return paged(rows.map((r) => ({ ...r, requestedBy: users.get(r.requestedById), approvedBy: r.approvedById ? users.get(r.approvedById) : null })), total, p);
});

export const POST = api({ perm: "adjustments.create", schema: adjustmentInput }, async (ctx) => createAdjustment(ctx.body, ctx.user, ctx.ip));
