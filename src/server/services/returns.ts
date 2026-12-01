import { z } from "zod";
import { PaymentMethod, ItemCondition } from "@prisma/client";
import { prisma } from "@/lib/db";
import { D, ZERO, round2 } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { moveStock, startOfToday } from "./inventory";
import { verifyApprover } from "./approval";
import { findOpenCashSession } from "./sales";
import { hasPerm } from "@/lib/permissions";

export const returnInput = z.object({
  saleId: z.string().min(1),
  items: z.array(z.object({ saleItemId: z.string().min(1), quantity: z.number().int().positive(), condition: z.nativeEnum(ItemCondition) })).min(1),
  reason: z.string().min(3).max(500),
  refundMethod: z.nativeEnum(PaymentMethod),
  approver: z.object({ username: z.string(), password: z.string() }).nullish(),
});

export async function createReturn(input: z.infer<typeof returnInput>, user: AuthUser, branchId: string, ip?: string | null) {
  const settings = await getSettings();
  const sale = await prisma.sale.findUnique({ where: { id: input.saleId }, include: { items: { include: { batch: true, medicine: true } } } });
  if (!sale) throw new AppError("not_found", 404);
  if (sale.status === "VOIDED" || sale.status === "RETURNED") throw new AppError("sale_not_returnable", 409, { status: sale.status });

  const ageDays = (Date.now() - sale.createdAt.getTime()) / 86400_000;
  const outsideWindow = ageDays > settings.pos.returnWindowDays;
  const needsApproval = settings.pos.returnsRequireApproval || outsideWindow;
  let approver: AuthUser | null = null;
  if (needsApproval && !hasPerm(user.permissions, "returns.approve")) {
    approver = await verifyApprover(input.approver, "returns.approve", user);
  }

  const itemsById = new Map(sale.items.map((i) => [i.id, i]));
  const today = startOfToday();
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "RET");
    let refund = ZERO;
    const ret = await tx.return.create({
      data: { number, saleId: sale.id, branchId, refundAmount: ZERO, refundMethod: input.refundMethod, reason: input.reason, processedById: user.id, approvedById: approver?.id ?? (needsApproval ? user.id : null) },
    });
    for (const ri of input.items) {
      const si = itemsById.get(ri.saleItemId);
      if (!si) throw new AppError("return_item_invalid", 422);
      if (ri.condition === "OPENED" && !settings.pos.allowReturnOfOpened) throw new AppError("return_opened_not_allowed", 422);
      // Guarded increment: returned quantity can never exceed sold quantity (concurrency-safe).
      const upd = await tx.$executeRaw`
        UPDATE "SaleItem" SET "returnedQuantity" = "returnedQuantity" + ${ri.quantity}
        WHERE "id" = ${si.id} AND "returnedQuantity" + ${ri.quantity} <= "quantity"`;
      if (upd === 0) throw new AppError("return_exceeds_sold", 422, { medicine: si.medicine.name, max: si.quantity - si.returnedQuantity });
      const unitNet = D(si.lineTotal).div(si.quantity);
      const amount = round2(unitNet.times(ri.quantity));
      refund = refund.plus(amount);
      // Only saleable, unexpired, ACTIVE batches go back into saleable inventory.
      const restock = ri.condition === "SALEABLE" && si.batch.status === "ACTIVE" && si.batch.expiryDate > today;
      await tx.returnItem.create({
        data: { returnId: ret.id, saleItemId: si.id, batchId: si.batchId, quantity: ri.quantity, refundAmount: amount, condition: ri.condition, restocked: restock },
      });
      if (restock) {
        await moveStock(tx, { batchId: si.batchId, delta: ri.quantity, type: "RETURN", userId: user.id, referenceType: "RETURN", referenceId: ret.id, approvedById: approver?.id });
      }
    }
    refund = round2(refund);
    let cashSessionId: string | null = null;
    const session = await findOpenCashSession(tx, user.id, branchId);
    if (input.refundMethod === "CASH" && !session) throw new AppError("no_open_cash_session", 409);
    if (session) {
      cashSessionId = session.id;
      await tx.cashTransaction.create({
        data: { sessionId: session.id, type: "REFUND", method: input.refundMethod, amount: refund.negated(), referenceType: "RETURN", referenceId: ret.id, userId: user.id, approvedById: approver?.id },
      });
    }
    await tx.return.update({ where: { id: ret.id }, data: { refundAmount: refund, cashSessionId } });
    const fresh = await tx.saleItem.findMany({ where: { saleId: sale.id } });
    const allReturned = fresh.every((i) => i.returnedQuantity >= i.quantity);
    await tx.sale.update({ where: { id: sale.id }, data: { status: allReturned ? "RETURNED" : "PARTIALLY_RETURNED" } });
    await audit({ userId: user.id, action: "RETURN_CREATE", entityType: "Return", entityId: ret.id, description: `${number} / ${sale.invoiceNumber}`, after: { refund: refund.toFixed(2), items: input.items, reason: input.reason }, approvedById: approver?.id, ip, branchId }, tx);
    return { ...ret, refundAmount: refund };
  });
}
