import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { startOfToday } from "@/server/services/inventory";

export const GET = api({ perm: "batches.view" }, async (ctx) => {
  const b = await prisma.batch.findUnique({
    where: { id: ctx.params.id },
    include: { medicine: true, supplier: true, receiptItem: { include: { receipt: { select: { id: true, number: true, supplierInvoiceNo: true } } } }, movements: { orderBy: { createdAt: "desc" }, take: 100 } },
  });
  if (!b || b.branchId !== ctx.branchId) throw new AppError("not_found", 404);
  const ledger = await prisma.inventoryMovement.aggregate({ where: { batchId: b.id }, _sum: { quantity: true } });
  const showCost = ctx.can("inventory.view_cost");
  return { ...b, purchasePrice: showCost ? b.purchasePrice : null, ledgerQuantity: ledger._sum.quantity ?? 0, reconciled: (ledger._sum.quantity ?? 0) === b.quantityAvailable };
});

/** Status (quarantine / recall / damage / release) and location changes. Quantity can only change via adjustments. */
export const PATCH = api({ perm: ["batches.edit", "batches.manage", "expiry.manage"], schema: z.object({ status: z.enum(["ACTIVE", "QUARANTINED", "DAMAGED", "RECALLED", "EXPIRED"]).optional(), location: z.string().max(80).nullish(), notes: z.string().max(500).nullish(), reason: z.string().min(3).max(300) }) }, async (ctx) => {
  const b = await prisma.batch.findUnique({ where: { id: ctx.params.id }, include: { medicine: { select: { name: true } } } });
  if (!b || b.branchId !== ctx.branchId) throw new AppError("not_found", 404);
  const { status, location, notes, reason } = ctx.body;
  if (status && status !== b.status) {
    ctx.require(["batches.manage", "expiry.manage"]);
    if (status === "ACTIVE" && b.expiryDate <= startOfToday()) throw new AppError("batch_expired_cannot_release", 409);
  }
  const upd = await prisma.$transaction(async (tx) => {
    const u = await tx.batch.update({ where: { id: b.id }, data: { ...(status ? { status } : {}), ...(location !== undefined ? { location } : {}), ...(notes !== undefined ? { notes } : {}) } });
    if (status && status !== b.status) {
      await tx.inventoryMovement.create({ data: { branchId: b.branchId, medicineId: b.medicineId, batchId: b.id, type: "STATUS_CHANGE", quantity: 0, previousQty: b.quantityAvailable, newQty: b.quantityAvailable, unitCost: b.purchasePrice, userId: ctx.user.id, notes: `${b.status} → ${status}: ${reason}` } });
    }
    await audit({ userId: ctx.user.id, action: status && status !== b.status ? "BATCH_STATUS_CHANGE" : "BATCH_UPDATE", entityType: "Batch", entityId: b.id, description: `${b.medicine.name} / ${b.batchNumber}: ${reason}`, before: { status: b.status, location: b.location }, after: { status: u.status, location: u.location }, ip: ctx.ip }, tx);
    return u;
  });
  return upd;
});
