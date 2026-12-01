import { Prisma, BatchStatus } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({ perm: "batches.view" }, async (ctx) => {
  const p = paging(ctx.query, ["expiryDate", "createdAt", "quantityAvailable", "batchNumber"], "expiryDate");
  if (!ctx.query.get("dir")) p.orderBy = { [p.sort]: "asc" };
  const where: Prisma.BatchWhereInput = { branchId: ctx.branchId };
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ batchNumber: { contains: q, mode: "insensitive" } }, { medicine: { name: { contains: q, mode: "insensitive" } } }, { medicine: { barcode: q } }];
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as BatchStatus;
  if (ctx.query.get("medicineId")) where.medicineId = ctx.query.get("medicineId")!;
  if (ctx.query.get("supplierId")) where.supplierId = ctx.query.get("supplierId")!;
  if (ctx.query.get("inStock") !== "0") where.quantityAvailable = { gt: 0 };
  const [rows, total] = await Promise.all([
    prisma.batch.findMany({ where, orderBy: p.orderBy, skip: p.skip, take: p.take, include: { medicine: { select: { name: true, nameAr: true, strength: true, sku: true } }, supplier: { select: { name: true } } } }),
    prisma.batch.count({ where }),
  ]);
  const showCost = ctx.can("inventory.view_cost");
  return paged(rows.map((r) => ({ ...r, purchasePrice: showCost ? r.purchasePrice : null })), total, p);
});
