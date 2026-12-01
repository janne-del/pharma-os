import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { createTransfer, transferInput } from "@/server/services/transfers";

export const GET = api({ perm: "transfers.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt"], "createdAt");
  const where = { OR: [{ fromBranchId: ctx.branchId }, { toBranchId: ctx.branchId }] };
  const [rows, total] = await Promise.all([
    prisma.stockTransfer.findMany({ where, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take, include: { fromBranch: { select: { name: true, nameAr: true } }, toBranch: { select: { name: true, nameAr: true } }, items: { include: { medicine: { select: { name: true } }, batch: { select: { batchNumber: true, expiryDate: true } } } } } }),
    prisma.stockTransfer.count({ where }),
  ]);
  return paged(rows, total, p);
});
export const POST = api({ perm: "transfers.create", schema: transferInput }, async (ctx) => createTransfer(ctx.body, ctx.user, ctx.branchId));
