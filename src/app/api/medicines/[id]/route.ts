import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { medicineSchema } from "@/server/schemas";
import { audit, diff } from "@/server/audit";
import { AppError } from "@/server/errors";
import { D } from "@/lib/money";
import { startOfToday } from "@/server/services/inventory";

export const GET = api({ perm: "medicines.view" }, async (ctx) => {
  const m = await prisma.medicine.findUnique({
    where: { id: ctx.params.id },
    include: {
      category: true, manufacturer: true,
      batches: { where: { branchId: ctx.branchId }, orderBy: { expiryDate: "asc" }, include: { supplier: { select: { name: true } } } },
      priceHistory: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!m) throw new AppError("not_found", 404);
  const showCost = ctx.can("inventory.view_cost");
  const today = startOfToday();
  const saleable = m.batches.filter((b) => b.status === "ACTIVE" && b.expiryDate > today).reduce((a, b) => a + b.quantityAvailable, 0);
  const movements = await prisma.inventoryMovement.findMany({ where: { medicineId: m.id, branchId: ctx.branchId }, orderBy: { createdAt: "desc" }, take: 50, include: { batch: { select: { batchNumber: true } } } });
  const purchases = await prisma.goodsReceiptItem.findMany({ where: { medicineId: m.id, receipt: { status: "CONFIRMED" } }, include: { receipt: { select: { number: true, confirmedAt: true, supplier: { select: { name: true } } } } }, orderBy: { receipt: { confirmedAt: "desc" } }, take: 20 });
  return {
    ...m,
    purchasePrice: showCost ? m.purchasePrice : null,
    batches: m.batches.map((b) => ({ ...b, purchasePrice: showCost ? b.purchasePrice : null })),
    priceHistory: m.priceHistory.map((h) => ({ ...h, oldPurchasePrice: showCost ? h.oldPurchasePrice : null, newPurchasePrice: showCost ? h.newPurchasePrice : null })),
    saleable,
    movements,
    purchases: showCost ? purchases : purchases.map((p) => ({ ...p, unitCost: null })),
  };
});

export const PATCH = api({ perm: "medicines.edit", schema: medicineSchema }, async (ctx) => {
  const before = await prisma.medicine.findUnique({ where: { id: ctx.params.id } });
  if (!before) throw new AppError("not_found", 404);
  const { priceChangeReason, ...data } = ctx.body;
  const priceChanged = !D(before.sellingPrice).equals(data.sellingPrice) || !D(before.purchasePrice).equals(data.purchasePrice);
  if (priceChanged) {
    ctx.require("medicines.price");
    if (!priceChangeReason) throw new AppError("price_reason_required", 422);
  }
  const upd = await prisma.$transaction(async (tx) => {
    if (priceChanged) {
      await tx.medicinePriceHistory.create({ data: { medicineId: before.id, oldPurchasePrice: before.purchasePrice, newPurchasePrice: data.purchasePrice, oldSellingPrice: before.sellingPrice, newSellingPrice: data.sellingPrice, source: "MANUAL", changedById: ctx.user.id, reason: priceChangeReason } });
    }
    return tx.medicine.update({ where: { id: before.id }, data });
  });
  const d = diff(before as unknown as Record<string, unknown>, data as unknown as Record<string, unknown>);
  await audit({ userId: ctx.user.id, action: priceChanged ? "PRICE_CHANGE" : "MEDICINE_UPDATE", entityType: "Medicine", entityId: before.id, description: before.name + (priceChangeReason ? ` — ${priceChangeReason}` : ""), before: d.before, after: d.after, ip: ctx.ip });
  return upd;
});

/** Archive (soft delete). Medicines with history are never hard-deleted. */
export const DELETE = api({ perm: "medicines.delete" }, async (ctx) => {
  const m = await prisma.medicine.findUnique({ where: { id: ctx.params.id } });
  if (!m) throw new AppError("not_found", 404);
  const restore = ctx.query.get("restore") === "1";
  await prisma.medicine.update({ where: { id: m.id }, data: { status: restore ? "ACTIVE" : "ARCHIVED" } });
  await audit({ userId: ctx.user.id, action: restore ? "MEDICINE_RESTORE" : "MEDICINE_ARCHIVE", entityType: "Medicine", entityId: m.id, description: m.name, ip: ctx.ip });
  return { ok: true };
});
