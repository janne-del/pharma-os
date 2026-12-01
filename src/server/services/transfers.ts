import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { moveStock } from "./inventory";
import { assertNotSelfApproval } from "./approval";

export const transferInput = z.object({
  toBranchId: z.string().min(1),
  notes: z.string().max(500).nullish(),
  items: z.array(z.object({ batchId: z.string().min(1), quantity: z.number().int().positive() })).min(1).max(200),
});

async function ensureEnabled() {
  const s = await getSettings();
  if (!s.general.multiBranch) throw new AppError("multibranch_disabled", 409);
}

export async function createTransfer(input: z.infer<typeof transferInput>, user: AuthUser, fromBranchId: string) {
  await ensureEnabled();
  if (input.toBranchId === fromBranchId) throw new AppError("transfer_same_branch", 422);
  const batches = await prisma.batch.findMany({ where: { id: { in: input.items.map((i) => i.batchId) }, branchId: fromBranchId } });
  if (batches.length !== new Set(input.items.map((i) => i.batchId)).size) throw new AppError("transfer_batch_invalid", 422);
  const bm = new Map(batches.map((b) => [b.id, b]));
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "TRF");
    const t = await tx.stockTransfer.create({
      data: { number, fromBranchId, toBranchId: input.toBranchId, notes: input.notes ?? null, createdById: user.id, status: "PENDING_APPROVAL", items: { create: input.items.map((i) => ({ batchId: i.batchId, medicineId: bm.get(i.batchId)!.medicineId, quantity: i.quantity })) } },
    });
    await audit({ userId: user.id, action: "TRANSFER_CREATE", entityType: "StockTransfer", entityId: t.id, description: number, after: input }, tx);
    return t;
  });
}

export async function transferAction(id: string, action: "approve" | "dispatch" | "receive" | "cancel", user: AuthUser, received?: { itemId: string; receivedQuantity: number; note?: string | null }[]) {
  await ensureEnabled();
  return prisma.$transaction(async (tx) => {
    const t = await tx.stockTransfer.findUnique({ where: { id }, include: { items: { include: { batch: true } } } });
    if (!t) throw new AppError("not_found", 404);
    const allowed: Record<string, string[]> = { approve: ["PENDING_APPROVAL"], dispatch: ["APPROVED"], receive: ["DISPATCHED"], cancel: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] };
    if (!allowed[action].includes(t.status)) throw new AppError("invalid_transition", 409, { from: t.status, action });
    let status = t.status;
    if (action === "approve") {
      assertNotSelfApproval(user, t.createdById);
      status = "APPROVED";
      await tx.stockTransfer.update({ where: { id }, data: { status, approvedById: user.id } });
    } else if (action === "dispatch") {
      for (const it of t.items) {
        await moveStock(tx, { batchId: it.batchId, delta: -it.quantity, type: "TRANSFER_OUT", userId: user.id, referenceType: "TRANSFER", referenceId: t.id });
      }
      status = "DISPATCHED";
      await tx.stockTransfer.update({ where: { id }, data: { status, dispatchedAt: new Date() } });
    } else if (action === "receive") {
      const rmap = new Map((received ?? []).map((r) => [r.itemId, r]));
      let partial = false;
      for (const it of t.items) {
        const r = rmap.get(it.id);
        const qty = Math.min(it.quantity, Math.max(0, r?.receivedQuantity ?? it.quantity));
        if (qty < it.quantity) partial = true;
        const src = it.batch;
        let dest = await tx.batch.findUnique({ where: { branchId_medicineId_batchNumber: { branchId: t.toBranchId, medicineId: it.medicineId, batchNumber: src.batchNumber } } });
        if (!dest) {
          dest = await tx.batch.create({ data: { branchId: t.toBranchId, medicineId: it.medicineId, batchNumber: src.batchNumber, supplierId: src.supplierId, purchaseDate: src.purchaseDate, expiryDate: src.expiryDate, purchasePrice: src.purchasePrice, sellingPrice: src.sellingPrice, quantityReceived: 0, quantityAvailable: 0, status: src.status } });
        }
        if (qty > 0) {
          await tx.batch.update({ where: { id: dest.id }, data: { quantityReceived: { increment: qty } } });
          await moveStock(tx, { batchId: dest.id, delta: qty, type: "TRANSFER_IN", userId: user.id, referenceType: "TRANSFER", referenceId: t.id });
        }
        await tx.stockTransferItem.update({ where: { id: it.id }, data: { receivedQuantity: qty, discrepancyNote: r?.note ?? null } });
      }
      status = partial ? "PARTIALLY_RECEIVED" : "RECEIVED";
      await tx.stockTransfer.update({ where: { id }, data: { status, receivedAt: new Date() } });
    } else {
      status = "CANCELLED";
      await tx.stockTransfer.update({ where: { id }, data: { status } });
    }
    await audit({ userId: user.id, action: `TRANSFER_${action.toUpperCase()}`, entityType: "StockTransfer", entityId: id, description: t.number, before: { status: t.status }, after: { status, received } }, tx);
    return { id, status };
  });
}
