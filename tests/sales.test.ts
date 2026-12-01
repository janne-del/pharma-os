import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { createSale, voidSale } from "@/server/services/sales";
import { createReturn } from "@/server/services/returns";
import { branchId, day, makeMedicine, makeUser, openCash, stock, setSetting } from "./helpers";
import type { AuthUser } from "@/server/auth";

const rid = () => crypto.randomUUID();
let owner: AuthUser, cashier: AuthUser, cashier2: AuthUser, manager: AuthUser, branch: string;

beforeAll(async () => {
  branch = await branchId();
  owner = (await import("@/server/auth").then((m) => prisma.user.findUniqueOrThrow({ where: { username: "owner" } }).then((u) => m.loadAuthUser(u.id))))!;
  cashier = await makeUser("cashier", { password: "Cashier123" });
  cashier2 = await makeUser("cashier");
  manager = await makeUser("manager", { password: "Manager123" });
  await openCash(cashier);
  await openCash(cashier2);
});

describe("POS sale transaction", () => {
  it("allocates FEFO across batches and decrements stock atomically", async () => {
    const m = await makeMedicine({ sellingPrice: 20 });
    await stock(m.id, [{ qty: 5, expiry: day(400), batch: "LATE" }, { qty: 3, expiry: day(60), batch: "EARLY" }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 4, discount: 0 }], payments: [{ method: "CASH", amount: 100 }] }, cashier, branch);
    expect(sale.items).toHaveLength(2);
    const early = sale.items.find((i) => i.batch.batchNumber === "EARLY")!;
    expect(early.quantity).toBe(3);
    expect(sale.items.find((i) => i.batch.batchNumber === "LATE")!.quantity).toBe(1);
    expect(sale.total.toString()).toBe("80");
    expect(sale.changeDue.toString()).toBe("20");
    const batches = await prisma.batch.findMany({ where: { medicineId: m.id } });
    expect(batches.reduce((a, b) => a + b.quantityAvailable, 0)).toBe(4);
    const movements = await prisma.inventoryMovement.findMany({ where: { medicineId: m.id, type: "SALE" } });
    expect(movements.reduce((a, b) => a + b.quantity, 0)).toBe(-4);
    const audit = await prisma.auditLog.findFirst({ where: { entityId: sale.id, action: "SALE_CREATE" } });
    expect(audit).not.toBeNull();
  });

  it("never sells expired, quarantined or recalled batches", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 10, expiry: day(200) }], owner);
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    // Simulate an expired batch and a quarantined batch.
    await prisma.batch.update({ where: { id: b.id }, data: { expiryDate: new Date(`${day(-1)}T00:00:00.000Z`) } });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch)).rejects.toMatchObject({ code: "insufficient_stock" });
    await prisma.batch.update({ where: { id: b.id }, data: { expiryDate: new Date(`${day(200)}T00:00:00.000Z`), status: "QUARANTINED" } });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch)).rejects.toMatchObject({ code: "insufficient_stock" });
    // Explicitly selecting the ineligible batch is also refused.
    await prisma.batch.update({ where: { id: b.id }, data: { status: "RECALLED" } });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0, batchId: b.id }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch)).rejects.toMatchObject({ code: "insufficient_stock" });
    expect((await prisma.sale.count({ where: { items: { some: { medicineId: m.id } } } }))).toBe(0);
  });

  it("is idempotent: duplicate submissions create exactly one sale", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 10, expiry: day(300) }], owner);
    const key = rid();
    const input = { clientRequestId: key, items: [{ medicineId: m.id, quantity: 2, discount: 0 }], payments: [{ method: "CASH" as const, amount: 20 }] };
    const results = await Promise.all([createSale(input, cashier, branch), createSale(input, cashier, branch), createSale(input, cashier, branch)]);
    expect(new Set(results.map((r) => r.sale.id)).size).toBe(1);
    expect(await prisma.sale.count({ where: { clientRequestId: key } })).toBe(1);
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    expect(b.quantityAvailable).toBe(8);
  });

  it("concurrent sales of the final units: one succeeds, stock never negative", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 2, expiry: day(300) }], owner);
    const attempt = (u: AuthUser) => createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 2, discount: 0 }], payments: [{ method: "CASH", amount: 20 }] }, u, branch);
    const res = await Promise.allSettled([attempt(cashier), attempt(cashier2), attempt(cashier)]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(res.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason.code === "insufficient_stock")).toBe(true);
    const b = await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } });
    expect(b.quantityAvailable).toBe(0);
    expect(await prisma.sale.count({ where: { items: { some: { medicineId: m.id } } } })).toBe(1);
  });

  it("records mixed payments and the cash drawer only gets net cash", async () => {
    const m = await makeMedicine({ sellingPrice: 50 });
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 3, discount: 0 }], payments: [{ method: "CARD", amount: 100 }, { method: "CASH", amount: 60 }] }, cashier, branch);
    expect(sale.payments).toHaveLength(2);
    expect(sale.changeDue.toString()).toBe("10");
    const tx = await prisma.cashTransaction.findMany({ where: { referenceId: sale.id } });
    expect(tx.find((t) => t.method === "CASH")!.amount.toString()).toBe("50");
    expect(tx.find((t) => t.method === "CARD")!.amount.toString()).toBe("100");
  });

  it("rejects insufficient payment and change from non-cash", async () => {
    const m = await makeMedicine({ sellingPrice: 50 });
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 40 }] }, cashier, branch)).rejects.toMatchObject({ code: "payment_insufficient" });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CARD", amount: 60 }] }, cashier, branch)).rejects.toMatchObject({ code: "change_exceeds_cash" });
  });

  it("requires a prescription reference for Rx medicines", async () => {
    const m = await makeMedicine({ requiresPrescription: true });
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch)).rejects.toMatchObject({ code: "prescription_required" });
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0, prescriptionRef: "RX-123 / Dr. Ali" }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch);
    expect(sale.items[0].prescriptionRef).toBe("RX-123 / Dr. Ali");
  });

  it("enforces discount limits with supervisor approval", async () => {
    const m = await makeMedicine({ sellingPrice: 100 });
    await stock(m.id, [{ qty: 10, expiry: day(300) }], owner);
    // cashier limit = 5%
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 15 }], payments: [{ method: "CASH", amount: 85 }], discountReason: "loyal" }, cashier, branch)).rejects.toMatchObject({ code: "approval_required" });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 15 }], payments: [{ method: "CASH", amount: 85 }], discountReason: "loyal", approver: { username: manager.username, password: "wrong" } }, cashier, branch)).rejects.toMatchObject({ code: "approval_invalid" });
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 3 }], payments: [{ method: "CASH", amount: 97 }] }, cashier, branch)).rejects.toMatchObject({ code: "discount_reason_required" });
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 15 }], payments: [{ method: "CASH", amount: 85 }], discountReason: "loyal", approver: { username: manager.username, password: "Manager123" } }, cashier, branch);
    expect(sale.discountApprovedById).toBe(manager.id);
    expect(sale.total.toString()).toBe("85");
    expect(await prisma.auditLog.count({ where: { entityId: sale.id, action: "DISCOUNT_APPLIED", approvedById: manager.id } })).toBe(1);
  });

  it("requires an open cash session when configured", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    const noDrawer = await makeUser("cashier");
    await expect(createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, noDrawer, branch)).rejects.toMatchObject({ code: "no_open_cash_session" });
    expect((await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } })).quantityAvailable).toBe(5);
  });

  it("void restores stock to the original batches and reverses cash", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 3, discount: 0 }], payments: [{ method: "CASH", amount: 30 }] }, cashier, branch);
    await openCash(manager);
    await voidSale(sale.id, "customer cancelled", manager);
    expect((await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } })).quantityAvailable).toBe(5);
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe("VOIDED");
    const refunds = await prisma.cashTransaction.findMany({ where: { referenceId: sale.id, type: "REFUND" } });
    expect(refunds.reduce((a, t) => a + Number(t.amount), 0)).toBe(-30);
    await expect(voidSale(sale.id, "again", manager)).rejects.toMatchObject({ code: "sale_not_voidable" });
  });
});

describe("Returns", () => {
  it("cannot exceed sold quantity; damaged items are not restocked", async () => {
    const m = await makeMedicine({ sellingPrice: 10 });
    await stock(m.id, [{ qty: 10, expiry: day(300) }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 3, discount: 0 }], payments: [{ method: "CASH", amount: 30 }] }, cashier, branch);
    const si = sale.items[0];
    await expect(createReturn({ saleId: sale.id, items: [{ saleItemId: si.id, quantity: 4, condition: "SALEABLE" }], reason: "too many", refundMethod: "CASH" }, cashier, branch)).rejects.toMatchObject({ code: "return_exceeds_sold" });
    const r1 = await createReturn({ saleId: sale.id, items: [{ saleItemId: si.id, quantity: 1, condition: "SALEABLE" }], reason: "not needed", refundMethod: "CASH" }, cashier, branch);
    expect(r1.refundAmount.toString()).toBe("10");
    expect((await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } })).quantityAvailable).toBe(8);
    await createReturn({ saleId: sale.id, items: [{ saleItemId: si.id, quantity: 1, condition: "DAMAGED" }], reason: "broken", refundMethod: "CASH" }, cashier, branch);
    expect((await prisma.batch.findFirstOrThrow({ where: { medicineId: m.id } })).quantityAvailable).toBe(8);
    await expect(createReturn({ saleId: sale.id, items: [{ saleItemId: si.id, quantity: 2, condition: "SALEABLE" }], reason: "x", refundMethod: "CASH" }, cashier, branch)).rejects.toMatchObject({ code: "return_exceeds_sold" });
    expect((await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).status).toBe("PARTIALLY_RETURNED");
    const refunds = await prisma.cashTransaction.findMany({ where: { type: "REFUND", referenceType: "RETURN", referenceId: r1.id } });
    expect(refunds[0].amount.toString()).toBe("-10");
  });

  it("opened items are refused unless the policy allows them", async () => {
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch);
    await expect(createReturn({ saleId: sale.id, items: [{ saleItemId: sale.items[0].id, quantity: 1, condition: "OPENED" }], reason: "opened", refundMethod: "CASH" }, cashier, branch)).rejects.toMatchObject({ code: "return_opened_not_allowed" });
  });

  it("returns outside the window need approval", async () => {
    await setSetting("pos", { returnWindowDays: 0 });
    const m = await makeMedicine();
    await stock(m.id, [{ qty: 5, expiry: day(300) }], owner);
    const { sale } = await createSale({ clientRequestId: rid(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CASH", amount: 10 }] }, cashier, branch);
    await prisma.$executeRaw`UPDATE "Sale" SET "createdAt" = now() - interval '2 days' WHERE id = ${sale.id}`;
    await expect(createReturn({ saleId: sale.id, items: [{ saleItemId: sale.items[0].id, quantity: 1, condition: "SALEABLE" }], reason: "late return", refundMethod: "CASH" }, cashier, branch)).rejects.toMatchObject({ code: "approval_required" });
    const r = await createReturn({ saleId: sale.id, items: [{ saleItemId: sale.items[0].id, quantity: 1, condition: "SALEABLE" }], reason: "late return", refundMethod: "CASH", approver: { username: manager.username, password: "Manager123" } }, cashier, branch);
    expect(r.approvedById).toBe(manager.id);
    await setSetting("pos", { returnWindowDays: 14 });
  });
});
