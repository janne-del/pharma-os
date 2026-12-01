import { z } from "zod";
import { AdjustmentType, MovementType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { moveStock } from "./inventory";
import { assertNotSelfApproval } from "./approval";
import { hasPerm } from "@/lib/permissions";
import { notifyPermission } from "./notifications";

export const adjustmentInput = z.object({
  batchId: z.string().min(1),
  type: z.nativeEnum(AdjustmentType),
  quantity: z.number().int().min(0).max(1e6), // for CORRECTION: the counted (actual) quantity
  reason: z.string().min(3).max(500),
});

const MOVEMENT: Record<AdjustmentType, MovementType> = {
  INCREASE: "ADJUSTMENT",
  DECREASE: "ADJUSTMENT",
  DAMAGE: "DAMAGE",
  EXPIRED: "EXPIRY_REMOVAL",
  MISSING: "ADJUSTMENT",
  CORRECTION: "CORRECTION",
};

export async function createAdjustment(input: z.infer<typeof adjustmentInput>, user: AuthUser, ip?: string | null) {
  const settings = await getSettings();
  const batch = await prisma.batch.findUnique({ where: { id: input.batchId }, include: { medicine: true } });
  if (!batch) throw new AppError("not_found", 404);
  let delta: number;
  if (input.type === "CORRECTION") delta = input.quantity - batch.quantityAvailable;
  else if (input.type === "INCREASE") delta = input.quantity;
  else delta = -input.quantity;
  if (delta === 0) throw new AppError("adjustment_no_change", 422);
  if (batch.quantityAvailable + delta < 0) throw new AppError("insufficient_stock", 409, { available: batch.quantityAvailable });

  const needsApproval =
    (delta > 0 && settings.inventory.increaseRequiresApproval) ||
    (delta < 0 && Math.abs(delta) > settings.inventory.adjustmentApprovalThresholdQty);
  const canApprove = hasPerm(user.permissions, "adjustments.approve");
  const autoApply = !needsApproval || canApprove;

  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "ADJ");
    const adj = await tx.stockAdjustment.create({
      data: { number, branchId: batch.branchId, batchId: batch.id, medicineId: batch.medicineId, type: input.type, quantity: Math.abs(delta), delta, reason: input.reason, requestedById: user.id, status: autoApply ? "APPLIED" : "PENDING", approvedById: autoApply ? user.id : null, decidedAt: autoApply ? new Date() : null },
    });
    if (autoApply) {
      await moveStock(tx, { batchId: batch.id, delta, type: MOVEMENT[input.type], userId: user.id, approvedById: user.id, referenceType: "ADJUSTMENT", referenceId: adj.id, notes: input.reason });
    } else {
      await notifyPermission(tx, "adjustments.approve", { category: "APPROVAL", titleKey: "notif.adjustment_pending", params: { number, medicine: batch.medicine.name }, link: "/stock-adjustments", priority: "HIGH", dedupeKey: `ADJ:${adj.id}` });
    }
    await audit({ userId: user.id, action: autoApply ? "STOCK_ADJUST_APPLY" : "STOCK_ADJUST_REQUEST", entityType: "StockAdjustment", entityId: adj.id, description: `${number} ${batch.medicine.name} / ${batch.batchNumber}`, before: { qty: batch.quantityAvailable }, after: { delta, type: input.type, reason: input.reason }, ip, branchId: batch.branchId }, tx);
    return adj;
  });
}

export async function decideAdjustment(id: string, approve: boolean, user: AuthUser, ip?: string | null) {
  return prisma.$transaction(async (tx) => {
    const adj = await tx.stockAdjustment.findUnique({ where: { id } });
    if (!adj) throw new AppError("not_found", 404);
    if (adj.status !== "PENDING") throw new AppError("adjustment_not_pending", 409);
    assertNotSelfApproval(user, adj.requestedById);
    const upd = await tx.stockAdjustment.updateMany({ where: { id, status: "PENDING" }, data: { status: approve ? "APPLIED" : "REJECTED", approvedById: user.id, decidedAt: new Date() } });
    if (upd.count === 0) throw new AppError("adjustment_not_pending", 409);
    if (approve) {
      await moveStock(tx, { batchId: adj.batchId, delta: adj.delta, type: MOVEMENT[adj.type], userId: adj.requestedById, approvedById: user.id, referenceType: "ADJUSTMENT", referenceId: adj.id, notes: adj.reason });
    }
    await audit({ userId: user.id, action: approve ? "STOCK_ADJUST_APPROVE" : "STOCK_ADJUST_REJECT", entityType: "StockAdjustment", entityId: id, description: adj.number, after: { delta: adj.delta }, approvedById: user.id, ip, branchId: adj.branchId }, tx);
    return { id, status: approve ? "APPLIED" : "REJECTED" };
  });
}
