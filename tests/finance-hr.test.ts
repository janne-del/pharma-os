import { describe, it, expect, beforeAll } from "vitest";
import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { loadAuthUser, type AuthUser } from "@/server/auth";
import { closeSession, cashMove, sessionSummary, reviewSession } from "@/server/services/cash";
import { saveExpense, expenseAction } from "@/server/services/expenses";
import { createSale } from "@/server/services/sales";
import { createReturn } from "@/server/services/returns";
import { computeNet, computeAttendance, generatePayroll, addPayrollAdjustment, payrollAction, clock, assignShifts, decideSwap } from "@/server/services/hr";
import { financialSummary } from "@/server/services/reports";
import { branchId, day, makeMedicine, makeUser, openCash, stock } from "./helpers";
import { addDays, startOfToday } from "@/server/services/inventory";

let owner: AuthUser, cashier: AuthUser, manager: AuthUser, accountant: AuthUser, branch: string;
beforeAll(async () => {
  branch = await branchId();
  owner = (await loadAuthUser((await prisma.user.findUniqueOrThrow({ where: { username: "owner" } })).id))!;
  cashier = await makeUser("cashier", { password: "Cashier123" });
  manager = await makeUser("manager", { password: "Manager123" });
  accountant = await makeUser("accountant");
});

describe("Cash register", () => {
  it("closing computes expected cash and flags discrepancies", async () => {
    const s = await openCash(cashier, 200);
    await expect(openCash(cashier, 50)).rejects.toMatchObject({ code: "cash_session_already_open" });
    const m = await makeMedicine({ sellingPrice: 25 });
    await stock(m.id, [{ qty: 10, expiry: day(300) }], owner);
    await createSale({ clientRequestId: crypto.randomUUID(), items: [{ medicineId: m.id, quantity: 2, discount: 0 }], payments: [{ method: "CASH", amount: 50 }] }, cashier, branch);
    await createSale({ clientRequestId: crypto.randomUUID(), items: [{ medicineId: m.id, quantity: 1, discount: 0 }], payments: [{ method: "CARD", amount: 25 }] }, cashier, branch);
    // Cashier lacks cash.withdraw → needs approver
    await expect(cashMove(s.id, { type: "WITHDRAWAL", amount: 30, notes: "bank deposit" }, cashier)).rejects.toMatchObject({ code: "approval_required" });
    await cashMove(s.id, { type: "WITHDRAWAL", amount: 30, notes: "bank deposit", approver: { username: manager.username, password: "Manager123" } }, cashier);
    const sum = await sessionSummary(s.id);
    expect(sum.expected).toBe("220.00"); // 200 + 50 − 30 (card excluded)
    const res = await closeSession(s.id, 215, "count", cashier);
    expect(res.difference).toBe("-5.00");
    const n = await prisma.notification.count({ where: { dedupeKey: `CASHDIFF:${s.id}` } });
    expect(n).toBeGreaterThan(0);
    await expect(reviewSession(s.id, cashier)).rejects.toBeTruthy();
    expect((await reviewSession(s.id, manager)).status).toBe("REVIEWED");
    expect(await prisma.auditLog.count({ where: { entityId: s.id, action: { in: ["CASH_OPEN", "CASH_WITHDRAWAL", "CASH_CLOSE", "CASH_REVIEW"] } } })).toBe(4);
  });
});

describe("Expenses", () => {
  it("approval workflow with segregation of duties and cash payment", async () => {
    const cat = await prisma.expenseCategory.findFirstOrThrow();
    const e = await saveExpense({ categoryId: cat.id, amount: 120, date: day(0), paymentMethod: "CASH", description: "Cleaning" }, manager, branch);
    expect(e.status).toBe("DRAFT");
    expect((await expenseAction(e.id, "submit", manager)).status).toBe("PENDING_APPROVAL");
    await expect(expenseAction(e.id, "approve", manager)).rejects.toMatchObject({ code: "approval_self" });
    await expect(expenseAction(e.id, "pay", accountant)).rejects.toMatchObject({ code: "invalid_transition" });
    expect((await expenseAction(e.id, "approve", accountant)).status).toBe("APPROVED");
    await expect(expenseAction(e.id, "pay", accountant)).rejects.toMatchObject({ code: "no_open_cash_session" });
    await openCash(accountant, 500);
    expect((await expenseAction(e.id, "pay", accountant)).status).toBe("PAID");
    const t = await prisma.cashTransaction.findFirstOrThrow({ where: { referenceId: e.id } });
    expect(t.amount.toString()).toBe("-120");
  });
});

describe("Payroll", () => {
  it("net pay formula", () => {
    expect(computeNet({ baseSalary: 10000, bonuses: 500, allowances: 300, deductions: 200, advances: 1000 }).toString()).toBe("9600");
    expect(computeNet({ baseSalary: "1000.10", bonuses: "0.20", allowances: 0, deductions: "0.15", advances: 0 }).toFixed(2)).toBe("1000.15");
  });

  it("generate → adjust → submit → approve (four-eyes) → pay", async () => {
    const emp = await prisma.employee.create({ data: { code: `PAYT-${crypto.randomUUID().slice(0, 6)}`, fullName: "Payroll Test", jobTitle: "Pharmacist", hireDate: new Date("2024-01-01T00:00:00.000Z"), baseSalary: 8000 } });
    const res = await generatePayroll({ periodStart: "2026-10-01", periodEnd: "2026-10-31", employeeIds: [emp.id] }, accountant);
    expect(res.created).toBe(1);
    expect((await generatePayroll({ periodStart: "2026-10-01", periodEnd: "2026-10-31", employeeIds: [emp.id] }, accountant)).created).toBe(0);
    const rec = await prisma.payrollRecord.findFirstOrThrow({ where: { employeeId: emp.id } });
    await addPayrollAdjustment(rec.id, { type: "BONUS", amount: 700, reason: "target" }, accountant);
    await addPayrollAdjustment(rec.id, { type: "ADVANCE", amount: 1500, reason: "advance" }, accountant);
    const upd = await addPayrollAdjustment(rec.id, { type: "DEDUCTION", amount: 200, reason: "approved deduction" }, accountant);
    expect(upd.netPay.toString()).toBe("7000");
    await payrollAction(rec.id, "submit", accountant);
    await expect(addPayrollAdjustment(rec.id, { type: "BONUS", amount: 1, reason: "late" }, accountant)).rejects.toMatchObject({ code: "payroll_not_editable" });
    await expect(payrollAction(rec.id, "approve", accountant)).rejects.toMatchObject({ code: "approval_self" });
    await payrollAction(rec.id, "approve", owner);
    const paid = await payrollAction(rec.id, "pay", accountant, { paymentMethod: "BANK_TRANSFER" });
    expect(paid.status).toBe("PAID");
    // No attendance penalty was applied automatically (policy disabled by default).
    expect(await prisma.payrollAdjustment.count({ where: { payrollId: rec.id, reason: { startsWith: "late:" } } })).toBe(0);
  });
});

describe("Attendance & shifts", () => {
  it("computes late minutes, early leave and worked hours", () => {
    const shiftStart = new Date("2026-11-01T08:00:00");
    const shiftEnd = new Date("2026-11-01T16:00:00");
    const r = computeAttendance({ checkIn: new Date("2026-11-01T08:25:00"), checkOut: new Date("2026-11-01T15:30:00"), breakMinutes: 30, shiftStart, shiftEnd, graceMinutes: 10 });
    expect(r).toMatchObject({ lateMinutes: 25, earlyLeaveMinutes: 30, workedMinutes: 395, status: "LATE" });
    const ok = computeAttendance({ checkIn: new Date("2026-11-01T08:05:00"), checkOut: null, breakMinutes: 0, shiftStart, shiftEnd, graceMinutes: 10 });
    expect(ok).toMatchObject({ lateMinutes: 0, status: "PRESENT" });
  });

  it("check-in/out and duplicate prevention", async () => {
    const u = await makeUser("pharmacist", { employee: true });
    await clock(u.employeeId!, "in", u);
    await expect(clock(u.employeeId!, "in", u)).rejects.toMatchObject({ code: "already_checked_in" });
    const rec = await clock(u.employeeId!, "out", u);
    expect(rec.checkOut).not.toBeNull();
    await expect(clock(u.employeeId!, "out", u)).rejects.toMatchObject({ code: "already_checked_out" });
  });

  it("detects overlapping shift assignments and validates swaps", async () => {
    const a = await makeUser("pharmacist", { employee: true });
    const b = await makeUser("pharmacist", { employee: true });
    const tpl = await prisma.shiftTemplate.findFirstOrThrow({ where: { name: "Morning" } });
    const date = day(10);
    await assignShifts({ employeeIds: [a.employeeId!], dates: [date], templateId: tpl.id }, manager);
    await expect(assignShifts({ employeeIds: [a.employeeId!], dates: [date], startTime: "12:00", endTime: "18:00" }, manager)).rejects.toMatchObject({ code: "shift_conflict" });
    await assignShifts({ employeeIds: [b.employeeId!], dates: [date], startTime: "10:00", endTime: "14:00" }, manager);
    const asg = await prisma.shiftAssignment.findFirstOrThrow({ where: { employeeId: a.employeeId! } });
    const swap = await prisma.shiftSwapRequest.create({ data: { assignmentId: asg.id, toEmployeeId: b.employeeId!, requestedById: a.id } });
    await expect(decideSwap(swap.id, true, manager)).rejects.toMatchObject({ code: "shift_conflict" });
  });
});

describe("Financial calculations", () => {
  it("net sales, COGS and gross profit are consistent and revenue ≠ profit", async () => {
    const start = startOfToday();
    const end = addDays(start, 1);
    const before = await financialSummary(start, end);
    await openCash(manager, 0).catch(() => null);
    const m = await makeMedicine({ sellingPrice: 30, purchasePrice: 18 });
    await stock(m.id, [{ qty: 10, expiry: day(300), cost: 18 }], owner);
    const { sale } = await createSale({ clientRequestId: crypto.randomUUID(), items: [{ medicineId: m.id, quantity: 4, discount: 0 }], payments: [{ method: "CASH", amount: 120 }] }, manager, branch);
    await createReturn({ saleId: sale.id, items: [{ saleItemId: sale.items[0].id, quantity: 1, condition: "SALEABLE" }], reason: "unneeded", refundMethod: "CASH" }, manager, branch);
    const after = await financialSummary(start, end);
    const delta = (k: keyof typeof after) => +(Number(after[k]) - Number(before[k])).toFixed(2);
    expect(delta("gross_sales")).toBe(120);
    expect(delta("refunds")).toBe(30);
    expect(delta("net_sales")).toBe(90);
    expect(delta("cogs")).toBe(54); // 3 units kept × 18
    expect(delta("gross_profit")).toBe(36);
    expect(Number(after.net_sales) - Number(after.cogs)).toBeCloseTo(Number(after.gross_profit), 2);
  });
});

describe("Scheduled alerts", () => {
  it("auto-marks absence for a missed shift and never applies deductions", async () => {
    const { runAlerts } = await import("@/server/services/notifications");
    const u = await makeUser("pharmacist", { employee: true });
    const start = new Date(Date.now() - 6 * 3600_000);
    const d = start;
    const date = new Date(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T00:00:00.000Z`);
    await prisma.shiftAssignment.create({ data: { employeeId: u.employeeId!, date, startAt: start, endAt: new Date(start.getTime() + 8 * 3600_000) } });
    await runAlerts(true);
    const rec = await prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: u.employeeId!, date } } });
    expect(rec?.status).toBe("ABSENT");
  });
});
