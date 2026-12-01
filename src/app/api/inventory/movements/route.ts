import { Prisma, MovementType } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({ perm: "inventory.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt"], "createdAt");
  const where: Prisma.InventoryMovementWhereInput = { branchId: ctx.branchId };
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  if (ctx.query.get("type")) where.type = ctx.query.get("type") as MovementType;
  if (ctx.query.get("medicineId")) where.medicineId = ctx.query.get("medicineId")!;
  if (ctx.query.get("batchId")) where.batchId = ctx.query.get("batchId")!;
  const [rows, total] = await Promise.all([
    prisma.inventoryMovement.findMany({ where, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take, include: { medicine: { select: { name: true, nameAr: true } }, batch: { select: { batchNumber: true } } } }),
    prisma.inventoryMovement.count({ where }),
  ]);
  const userIds = [...new Set(rows.flatMap((r) => [r.userId, r.approvedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return paged(rows.map((r) => ({ ...r, unitCost: ctx.can("inventory.view_cost") ? r.unitCost : null, user: r.userId ? users.get(r.userId) : null, approver: r.approvedById ? users.get(r.approvedById) : null })), total, p);
});
