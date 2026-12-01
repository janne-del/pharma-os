import { z } from "zod";
import { PaymentMethod } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { D, ZERO, round2, sum } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { moveStock, startOfToday } from "./inventory";
import { assertNotSelfApproval } from "./approval";
import { findOpenCashSession } from "./sales";
import { notifyPermission } from "./notifications";

export const poInput = z.object({
  supplierId: z.string().min(1),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  notes: z.string().max(1000).nullish(),
  items: z.array(z.object({ medicineId: z.string().min(1), quantity: z.number().int().positive().max(1e6), estimatedUnitCost: z.number().min(0).max(1e8) })).min(1).max(500),
});

export async function savePO(input: z.infer<typeof poInput>, user: AuthUser, branchId: string, id?: string) {
  const total = round2(sum(input.items.map((i) => D(i.estimatedUnitCost).times(i.quantity))));
  return prisma.$transaction(async (tx) => {
    if (id) {
      const po = await tx.purchaseOrder.findUnique({ where: { id } });
      if (!po) throw new AppError("not_found", 404);
      if (po.status !== "DRAFT") throw new AppError("po_not_editable", 409, { status: po.status });
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
      const upd = await tx.purchaseOrder.update({
        where: { id },
        data: { supplierId: input.supplierId, expectedDate: input.expectedDate ? new Date(input.expectedDate) : null, notes: input.notes ?? null, total, items: { create: input.items } },
      });
      await audit({ userId: user.id, action: "PO_UPDATE", entityType: "PurchaseOrder", entityId: id, description: po.number, after: { total, items: input.items.length } }, tx);
      return upd;
    }
    const number = await nextNumber(tx, "PO");
    const po = await tx.purchaseOrder.create({
      data: { number, branchId, supplierId: input.supplierId, expectedDate: input.expectedDate ? new Date(input.expectedDate) : null, notes: input.notes ?? null, total, createdById: user.id, items: { create: input.items } },
    });
    await audit({ userId: user.id, action: "PO_CREATE", entityType: "PurchaseOrder", entityId: po.id, description: number, after: { total, items: input.items.length } }, tx);
    return po;
  });
}

const transitions: Record<string, string[]> = {
  submit: ["DRAFT"],
  approve: ["PENDING_APPROVAL"],
  reject: ["PENDING_APPROVAL"],
  send: ["APPROVED"],
  cancel: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT"],
};

export async function poAction(id: string, action: keyof typeof transitions, user: AuthUser, reason?: string) {
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { receipts: { where: { status: "CONFIRMED" } } } });
    if (!po) throw new AppError("not_found", 404);
    if (!transitions[action].includes(po.status)) throw new AppError("invalid_transition", 409, { from: po.status, action });
    let status = po.status;
    const data: Record<string, unknown> = {};
    if (action === "submit") {
      const threshold = settings.employees.poApprovalThreshold;
      status = threshold > 0 && D(po.total).lessThanOrEqualTo(threshold) ? "APPROVED" : "PENDING_APPROVAL";
      if (status === "APPROVED") Object.assign(data, { approvedById: user.id, approvedAt: new Date() });
      else await notifyPermission(tx, "purchase_orders.approve", { category: "APPROVAL", titleKey: "notif.po_pending", params: { number: po.number }, link: `/purchase-orders/${po.id}`, priority: "HIGH", dedupeKey: `PO_PENDING:${po.id}` });
    } else if (action === "approve") {
      assertNotSelfApproval(user, po.createdById);
      status = "APPROVED";
      Object.assign(data, { approvedById: user.id, approvedAt: new Date() });
    } else if (action === "reject") {
      assertNotSelfApproval(user, po.createdById);
      status = "DRAFT";
    } else if (action === "send") {
      status = "SENT";
      data.sentAt = new Date();
    } else if (action === "cancel") {
      if (po.receipts.length > 0) throw new AppError("po_has_receipts", 409);
      status = "CANCELLED";
    }
    const upd = await tx.purchaseOrder.update({ where: { id }, data: { ...data, status } });
    await audit({ userId: user.id, action: `PO_${action.toUpperCase()}`, entityType: "PurchaseOrder", entityId: id, description: `${po.number}${reason ? `: ${reason}` : ""}`, before: { status: po.status }, after: { status } }, tx);
    return upd;
  });
}

export const receiptInput = z.object({
  purchaseOrderId: z.string().nullish(),
  supplierId: z.string().min(1),
  supplierInvoiceNo: z.string().max(80).nullish(),
  notes: z.string().max(1000).nullish(),
  paidAmount: z.number().min(0).max(1e10).default(0),
  paymentMethod: z.nativeEnum(PaymentMethod).default("CASH"),
  items: z
    .array(
      z.object({
        poItemId: z.string().nullish(),
        medicineId: z.string().min(1),
        batchNumber: z.string().min(1).max(60),
        expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        quantity: z.number().int().min(0).max(1e6),
        damagedQuantity: z.number().int().min(0).max(1e6).default(0),
        unitCost: z.number().min(0).max(1e8),
        sellingPrice: z.number().min(0).max(1e8).nullish(),
        discrepancyNote: z.string().max(300).nullish(),
      }),
    )
    .min(1)
    .max(500),
});

/** Creates a DRAFT receipt. Stock is NOT touched until confirmReceipt(). */
export async function createReceipt(input: z.infer<typeof receiptInput>, user: AuthUser, branchId: string) {
  const today = startOfToday();
  for (const it of input.items) {
    if (new Date(it.expiryDate) <= today && it.quantity > 0) throw new AppError("receipt_expired_item", 422, { batch: it.batchNumber });
  }
  if (input.purchaseOrderId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: input.purchaseOrderId }, include: { items: true } });
    if (!po) throw new AppError("not_found", 404);
    if (!["APPROVED", "SENT", "PARTIALLY_RECEIVED"].includes(po.status)) throw new AppError("po_not_receivable", 409, { status: po.status });
    if (po.supplierId !== input.supplierId) throw new AppError("po_supplier_mismatch", 422);
    const ids = new Set(po.items.map((i) => i.id));
    for (const it of input.items) if (it.poItemId && !ids.has(it.poItemId)) throw new AppError("po_item_invalid", 422);
  }
  const totalCost = round2(sum(input.items.map((i) => D(i.unitCost).times(i.quantity))));
  if (D(input.paidAmount).greaterThan(totalCost)) throw new AppError("overpayment", 422);
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "GRN");
    const r = await tx.goodsReceipt.create({
      data: {
        number,
        branchId,
        purchaseOrderId: input.purchaseOrderId || null,
        supplierId: input.supplierId,
        supplierInvoiceNo: input.supplierInvoiceNo || null,
        notes: input.notes || null,
        paymentMethod: input.paidAmount ? input.paymentMethod : null,
        totalCost,
        paidAmount: input.paidAmount,
        receivedById: user.id,
        items: {
          create: input.items.map((i) => ({
            poItemId: i.poItemId || null,
            medicineId: i.medicineId,
            batchNumber: i.batchNumber.trim(),
            expiryDate: new Date(i.expiryDate),
            quantity: i.quantity,
            damagedQuantity: i.damagedQuantity,
            unitCost: i.unitCost,
            sellingPrice: i.sellingPrice ?? null,
            discrepancyNote: i.discrepancyNote || null,
          })),
        },
      },
    });
    await audit({ userId: user.id, action: "RECEIPT_CREATE", entityType: "GoodsReceipt", entityId: r.id, description: number, after: { totalCost, items: input.items.length } }, tx);
    return r;
  });
}

/** Confirms a receipt: creates/increments batches, writes movements, updates PO, supplier ledger, cash. */
export async function confirmReceipt(id: string, user: AuthUser, ip?: string | null) {
  return prisma.$transaction(
    async (tx) => {
      const upd = await tx.goodsReceipt.updateMany({ where: { id, status: "DRAFT" }, data: { status: "CONFIRMED", confirmedById: user.id, confirmedAt: new Date() } });
      if (upd.count === 0) throw new AppError("receipt_not_draft", 409);
      const r = await tx.goodsReceipt.findUniqueOrThrow({ where: { id }, include: { items: { include: { medicine: true } } } });
      for (const it of r.items) {
        if (it.quantity > 0) {
          const existing = await tx.batch.findUnique({ where: { branchId_medicineId_batchNumber: { branchId: r.branchId, medicineId: it.medicineId, batchNumber: it.batchNumber } } });
          let batchId: string;
          if (existing) {
            if (existing.expiryDate.toISOString().slice(0, 10) !== it.expiryDate.toISOString().slice(0, 10)) {
              throw new AppError("batch_expiry_mismatch", 409, { batch: it.batchNumber });
            }
            batchId = existing.id;
            await tx.batch.update({ where: { id: batchId }, data: { quantityReceived: { increment: it.quantity } } });
          } else {
            const b = await tx.batch.create({
              data: {
                branchId: r.branchId,
                medicineId: it.medicineId,
                batchNumber: it.batchNumber,
                supplierId: r.supplierId,
                receiptItemId: it.id,
                purchaseDate: r.receivedAt,
                expiryDate: it.expiryDate,
                purchasePrice: it.unitCost,
                sellingPrice: it.sellingPrice,
                quantityReceived: it.quantity,
                quantityAvailable: 0,
              },
            });
            batchId = b.id;
          }
          await moveStock(tx, { batchId, delta: it.quantity, type: "PURCHASE_RECEIPT", userId: user.id, referenceType: "RECEIPT", referenceId: r.id, notes: r.number });
        }
        if (it.poItemId) {
          await tx.purchaseOrderItem.update({ where: { id: it.poItemId }, data: { receivedQuantity: { increment: it.quantity + it.damagedQuantity } } });
        }
        // Latest cost & optional new selling price, with price history.
        const m = it.medicine;
        const newSell = it.sellingPrice ?? m.sellingPrice;
        if (!D(m.purchasePrice).equals(it.unitCost) || !D(m.sellingPrice).equals(newSell)) {
          await tx.medicinePriceHistory.create({
            data: { medicineId: m.id, oldPurchasePrice: m.purchasePrice, newPurchasePrice: it.unitCost, oldSellingPrice: m.sellingPrice, newSellingPrice: newSell, source: "RECEIPT", changedById: user.id, reason: r.number },
          });
          await tx.medicine.update({ where: { id: m.id }, data: { purchasePrice: it.unitCost, sellingPrice: newSell } });
        }
      }
      if (r.purchaseOrderId) {
        const items = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: r.purchaseOrderId } });
        const done = items.every((i) => i.receivedQuantity >= i.quantity);
        await tx.purchaseOrder.update({ where: { id: r.purchaseOrderId }, data: { status: done ? "RECEIVED" : "PARTIALLY_RECEIVED" } });
      }
      // Supplier ledger: invoice (+) then payment (−).
      if (D(r.totalCost).greaterThan(0)) {
        await tx.supplierTransaction.create({ data: { supplierId: r.supplierId, type: "INVOICE", amount: r.totalCost, reference: r.supplierInvoiceNo ?? r.number, referenceType: "RECEIPT", referenceId: r.id, createdById: user.id } });
      }
      if (D(r.paidAmount).greaterThan(0)) {
        const method: PaymentMethod = r.paymentMethod ?? "CASH";
        await recordSupplierPayment(tx, { supplierId: r.supplierId, amount: Number(r.paidAmount), method, reference: r.number, notes: null }, user, r.branchId, r.id);
      }
      await audit({ userId: user.id, action: "RECEIPT_CONFIRM", entityType: "GoodsReceipt", entityId: r.id, description: r.number, after: { totalCost: r.totalCost, paid: r.paidAmount }, ip, branchId: r.branchId }, tx);
      return r;
    },
    { timeout: 30000 },
  );
}

export const supplierPaymentInput = z.object({
  supplierId: z.string().min(1),
  amount: z.number().positive().max(1e10),
  method: z.nativeEnum(PaymentMethod),
  reference: z.string().max(120).nullish(),
  notes: z.string().max(500).nullish(),
});

export async function recordSupplierPayment(
  tx: Tx,
  p: z.infer<typeof supplierPaymentInput>,
  user: AuthUser,
  branchId: string,
  receiptId?: string,
) {
  const t = await tx.supplierTransaction.create({
    data: { supplierId: p.supplierId, type: "PAYMENT", amount: D(p.amount).negated(), method: p.method, reference: p.reference ?? null, referenceType: receiptId ? "RECEIPT" : null, referenceId: receiptId ?? null, notes: p.notes ?? null, createdById: user.id },
  });
  if (p.method === "CASH") {
    const session = await findOpenCashSession(tx, user.id, branchId);
    if (!session) throw new AppError("no_open_cash_session", 409);
    await tx.cashTransaction.create({ data: { sessionId: session.id, type: "SUPPLIER_PAYMENT", method: "CASH", amount: D(p.amount).negated(), referenceType: "SUPPLIER_TXN", referenceId: t.id, userId: user.id } });
  }
  await audit({ userId: user.id, action: "SUPPLIER_PAYMENT", entityType: "Supplier", entityId: p.supplierId, description: p.reference ?? undefined, after: { amount: p.amount, method: p.method } }, tx);
  return t;
}

export async function supplierBalances(ids?: string[]) {
  const rows = await prisma.supplierTransaction.groupBy({ by: ["supplierId"], where: ids ? { supplierId: { in: ids } } : undefined, _sum: { amount: true } });
  return new Map(rows.map((r) => [r.supplierId, r._sum.amount ?? ZERO]));
}

export const supplierReturnInput = z.object({
  batchId: z.string().min(1),
  quantity: z.number().int().positive(),
  reason: z.string().min(3).max(300),
  creditAmount: z.number().min(0).max(1e9).nullish(), // defaults to qty × batch cost
});

/** Return stock to the supplier: removes units from the batch and books a credit in the supplier ledger. */
export async function returnToSupplier(input: z.infer<typeof supplierReturnInput>, user: AuthUser, ip?: string | null) {
  return prisma.$transaction(async (tx) => {
    const b = await tx.batch.findUnique({ where: { id: input.batchId }, include: { medicine: { select: { name: true } } } });
    if (!b) throw new AppError("not_found", 404);
    if (!b.supplierId) throw new AppError("batch_no_supplier", 422);
    const number = await nextNumber(tx, "SRN");
    await moveStock(tx, { batchId: b.id, delta: -input.quantity, type: "SUPPLIER_RETURN", userId: user.id, referenceType: "SUPPLIER_RETURN", referenceId: number, notes: input.reason });
    const credit = round2(input.creditAmount != null ? D(input.creditAmount) : D(b.purchasePrice).times(input.quantity));
    if (credit.greaterThan(0)) {
      await tx.supplierTransaction.create({ data: { supplierId: b.supplierId, type: "RETURN", amount: credit.negated(), reference: number, referenceType: "BATCH", referenceId: b.id, notes: `${b.medicine.name} / ${b.batchNumber} × ${input.quantity}: ${input.reason}`, createdById: user.id } });
    }
    await audit({ userId: user.id, action: "SUPPLIER_RETURN", entityType: "Batch", entityId: b.id, description: `${number} ${b.medicine.name} / ${b.batchNumber}`, after: { quantity: input.quantity, credit: credit.toFixed(2), reason: input.reason }, ip, branchId: b.branchId }, tx);
    return { number, credit: credit.toFixed(2) };
  });
}
