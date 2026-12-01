import { z } from "zod";
import { PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/db";
import { D } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { assertNotSelfApproval } from "./approval";
import { findOpenCashSession } from "./sales";
import { notifyPermission } from "./notifications";

export const expenseInput = z.object({
  categoryId: z.string().min(1),
  amount: z.number().positive().max(1e10),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentMethod: z.nativeEnum(PaymentMethod),
  description: z.string().min(2).max(500),
  attachmentPath: z.string().regex(/^[a-f0-9]{32}\.(pdf|png|jpg)$/).nullish(),
});

export async function saveExpense(input: z.infer<typeof expenseInput>, user: AuthUser, branchId: string, id?: string) {
  if (id) {
    const e = await prisma.expense.findUnique({ where: { id } });
    if (!e) throw new AppError("not_found", 404);
    if (e.status !== "DRAFT" && e.status !== "REJECTED") throw new AppError("expense_not_editable", 409);
    const upd = await prisma.expense.update({ where: { id }, data: { ...input, date: new Date(input.date), status: "DRAFT", rejectReason: null } });
    await audit({ userId: user.id, action: "EXPENSE_UPDATE", entityType: "Expense", entityId: id, description: e.number, before: { amount: e.amount }, after: { amount: input.amount } });
    return upd;
  }
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "EXP");
    const e = await tx.expense.create({ data: { ...input, date: new Date(input.date), number, branchId, createdById: user.id } });
    await audit({ userId: user.id, action: "EXPENSE_CREATE", entityType: "Expense", entityId: e.id, description: number, after: { amount: input.amount } }, tx);
    return e;
  });
}

export async function expenseAction(id: string, action: "submit" | "approve" | "reject" | "pay", user: AuthUser, reason?: string | null) {
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const e = await tx.expense.findUnique({ where: { id } });
    if (!e) throw new AppError("not_found", 404);
    const from = e.status;
    let data: Record<string, unknown> = {};
    if (action === "submit") {
      if (from !== "DRAFT") throw new AppError("invalid_transition", 409);
      const thr = settings.employees.expenseApprovalThreshold;
      if (thr > 0 && D(e.amount).lessThanOrEqualTo(thr)) data = { status: "APPROVED", approvedById: user.id, approvedAt: new Date() };
      else {
        data = { status: "PENDING_APPROVAL" };
        await notifyPermission(tx, "expenses.approve", { category: "APPROVAL", titleKey: "notif.expense_pending", params: { number: e.number, amount: String(e.amount) }, link: "/expenses", priority: "NORMAL", dedupeKey: `EXP_PENDING:${e.id}` });
      }
    } else if (action === "approve" || action === "reject") {
      if (from !== "PENDING_APPROVAL") throw new AppError("invalid_transition", 409);
      assertNotSelfApproval(user, e.createdById);
      data = action === "approve" ? { status: "APPROVED", approvedById: user.id, approvedAt: new Date() } : { status: "REJECTED", approvedById: user.id, rejectReason: reason ?? null };
    } else if (action === "pay") {
      if (from !== "APPROVED") throw new AppError("invalid_transition", 409);
      data = { status: "PAID", paidAt: new Date() };
      if (e.paymentMethod === "CASH") {
        const session = await findOpenCashSession(tx, user.id, e.branchId);
        if (!session) throw new AppError("no_open_cash_session", 409);
        await tx.cashTransaction.create({ data: { sessionId: session.id, type: "EXPENSE", method: "CASH", amount: D(e.amount).negated(), referenceType: "EXPENSE", referenceId: e.id, userId: user.id, notes: e.description } });
      }
    }
    const upd = await tx.expense.updateMany({ where: { id, status: from }, data });
    if (upd.count === 0) throw new AppError("concurrency_retry", 409);
    await audit({ userId: user.id, action: `EXPENSE_${action.toUpperCase()}`, entityType: "Expense", entityId: id, description: e.number, before: { status: from }, after: { status: data.status, reason } }, tx);
    return { id, status: data.status };
  });
}
