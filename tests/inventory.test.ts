import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "@/lib/db";
import { loadAuthUser, type AuthUser } from "@/server/auth";
import { createReceipt, confirmReceipt, savePO, poAction, recordSupplierPayment, supplierBalances, returnToSupplier } from "@/server/services/purchasing";
import { createAdjustment, decideAdjustment } from "@/server/services/adjustments";
import { branchId, day, makeMedicine, makeSupplier, makeUser, openCash, stock } from "./helpers";

let owner: AuthUser, inv: AuthUser, pharmacist: AuthUser, manager: AuthUser, branch: string;
beforeAll(async () => {
  branch = await branchId();
  owner = (await loadAuthUser((await prisma.user.findUniqueOrThrow({ where: { username: "owner" } })).id))!;
  inv = await makeUser("inventory_manager");
  pharmacist = await makeUser("pharmacist");
  manager = await makeUser("manager");
});

describe("Purchasing & receiving", () => {
  it("does not touch stock until a receipt is confirmed", async () => {
    const m = await makeMedicine();
    const sup = await makeSupplier();
    const r = await createReceipt({ supplierId: sup.id, paidAmount: 0, paymentMethod: "CASH", items: [{ medicineId: m.id, batchNumber: "X1", expiryDate: day(300), quantity: 10, damagedQuantity: 2, unitCost: 5 }] }, inv, branch);
    expect(await prisma.batch.count({ where: { medicineId: m.id } })).toBe(0);
    await confirmReceipt(r.id, inv);
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    expect(b.quantityAvailable).toBe(10); // damaged units are recorded but not added to saleable stock
    expect((await supplierBalances([sup.id])).get(sup.id)!.toString()).toBe("50");
    await expect(confirmReceipt(r.id, inv)).rejects.toMatchObject({ code: "receipt_not_draft" });
  });

  it("rejects receiving already-expired goods", async () => {
    const m = await makeMedicine();
    const sup = await makeSupplier();
    await expect(createReceipt({ supplierId: sup.id, paidAmount: 0, paymentMethod: "CASH", items: [{ medicineId: m.id, batchNumber: "OLD", expiryDate: day(-5), quantity: 5, damagedQuantity: 0, unitCost: 5 }] }, inv, branch)).rejects.toMatchObject({ code: "receipt_expired_item" });
  });

  it("PO approval workflow, four-eyes, and partial receiving", async () => {
    const m = await makeMedicine();
    const sup = await makeSupplier();
    const po = await savePO({ supplierId: sup.id, items: [{ medicineId: m.id, quantity: 20, estimatedUnitCost: 5 }] }, inv, branch);
    expect((await poAction(po.id, "submit", inv)).status).toBe("PENDING_APPROVAL");
    await expect(poAction(po.id, "approve", inv)).rejects.toMatchObject({ code: "approval_self" });
    expect((await poAction(po.id, "approve", manager)).status).toBe("APPROVED");
    const full = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { items: true } });
    const r = await createReceipt({ purchaseOrderId: po.id, supplierId: sup.id, paidAmount: 0, paymentMethod: "CASH", items: [{ poItemId: full.items[0].id, medicineId: m.id, batchNumber: "P1", expiryDate: day(300), quantity: 8, damagedQuantity: 0, unitCost: 5.5 }] }, inv, branch);
    await confirmReceipt(r.id, inv);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("PARTIALLY_RECEIVED");
    const r2 = await createReceipt({ purchaseOrderId: po.id, supplierId: sup.id, paidAmount: 0, paymentMethod: "CASH", items: [{ poItemId: full.items[0].id, medicineId: m.id, batchNumber: "P2", expiryDate: day(320), quantity: 12, damagedQuantity: 0, unitCost: 5.5 }] }, inv, branch);
    await confirmReceipt(r2.id, inv);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("RECEIVED");
    // Price history captured from receipt cost
    expect(await prisma.medicinePriceHistory.count({ where: { medicineId: m.id, source: "RECEIPT" } })).toBeGreaterThan(0);
  });

  it("supplier balance is computed from ledger transactions", async () => {
    const m = await makeMedicine();
    const { supplier } = await stock(m.id, [{ qty: 10, expiry: day(300), cost: 7 }], inv);
    await openCash(owner).catch(() => null); // owner may already hold an open drawer from a previous run
    await prisma.$transaction((tx) => recordSupplierPayment(tx, { supplierId: supplier.id, amount: 30, method: "CASH" }, owner, branch));
    expect((await supplierBalances([supplier.id])).get(supplier.id)!.toString()).toBe("40");
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    await returnToSupplier({ batchId: b.id, quantity: 2, reason: "near expiry" }, owner);
    expect((await supplierBalances([supplier.id])).get(supplier.id)!.toString()).toBe("26");
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).quantityAvailable).toBe(8);
  });
});

describe("Stock adjustments", () => {
  it("require approval from a different user and never change stock untracked", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 10, expiry: day(300) }], inv);
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    const adj = await createAdjustment({ batchId: b.id, type: "DAMAGE", quantity: 3, reason: "dropped box" }, pharmacist);
    expect(adj.status).toBe("PENDING");
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).quantityAvailable).toBe(10);
    await expect(decideAdjustment(adj.id, true, pharmacist)).rejects.toBeTruthy();
    await decideAdjustment(adj.id, true, manager);
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).quantityAvailable).toBe(7);
    await expect(decideAdjustment(adj.id, true, manager)).rejects.toMatchObject({ code: "adjustment_not_pending" });
    const mv = await prisma.inventoryMovement.findFirstOrThrow({ where: { referenceId: adj.id } });
    expect(mv.type).toBe("DAMAGE");
    expect(mv.approvedById).toBe(manager.id);
    // Correction to a counted quantity
    const corr = await createAdjustment({ batchId: b.id, type: "CORRECTION", quantity: 9, reason: "stock count" }, manager);
    expect(corr.status).toBe("APPLIED");
    expect((await prisma.batch.findUniqueOrThrow({ where: { id: b.id } })).quantityAvailable).toBe(9);
    // Cannot go negative
    await expect(createAdjustment({ batchId: b.id, type: "MISSING", quantity: 50, reason: "lost" }, manager)).rejects.toMatchObject({ code: "insufficient_stock" });
  });

  it("batch quantities reconcile with movement history", async () => {
    const rows = await prisma.$queryRaw<{ c: number }[]>`
      SELECT COUNT(*)::int AS c FROM (SELECT b.id FROM "Batch" b LEFT JOIN "InventoryMovement" m ON m."batchId" = b.id GROUP BY b.id HAVING b."quantityAvailable" <> COALESCE(SUM(m.quantity),0)) x`;
    expect(rows[0].c).toBe(0);
  });

  it("database rejects negative stock and audit log edits", async () => {
    const b = await prisma.batch.findFirstOrThrow();
    await expect(prisma.batch.update({ where: { id: b.id }, data: { quantityAvailable: -1 } })).rejects.toBeTruthy();
    const a = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.auditLog.update({ where: { id: a.id }, data: { description: "tampered" } })).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: a.id } })).rejects.toThrow(/append-only/);
  });
});
