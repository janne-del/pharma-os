import { Prisma } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { createReturn, returnInput } from "@/server/services/returns";

export const GET = api({ perm: "returns.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt", "refundAmount"], "createdAt");
  const where: Prisma.ReturnWhereInput = { branchId: ctx.branchId };
  if (!ctx.can("sales.view_all")) where.processedById = ctx.user.id;
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ number: { contains: q, mode: "insensitive" } }, { sale: { invoiceNumber: { contains: q, mode: "insensitive" } } }];
  const [rows, total] = await Promise.all([
    prisma.return.findMany({ where, orderBy: p.orderBy, skip: p.skip, take: p.take, include: { sale: { select: { invoiceNumber: true } }, items: { include: { saleItem: { include: { medicine: { select: { name: true } } } } } } } }),
    prisma.return.count({ where }),
  ]);
  const ids = [...new Set(rows.flatMap((r) => [r.processedById, r.approvedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return paged(rows.map((r) => ({ ...r, processedBy: users.get(r.processedById), approvedBy: r.approvedById ? users.get(r.approvedById) : null })), total, p);
});

export const POST = api({ perm: "returns.create", schema: returnInput }, async (ctx) => createReturn(ctx.body, ctx.user, ctx.branchId, ctx.ip));
