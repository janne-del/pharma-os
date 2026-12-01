import { z } from "zod";
import { prisma } from "@/lib/db";
import { D, ZERO, round2 } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { hasPerm } from "@/lib/permissions";
import { verifyApprover } from "./approval";
import { notifyPermission } from "./notifications";

export async function openSession(registerId: string, openingBalance: number, user: AuthUser, shiftAssignmentId?: string | null) {
  const reg = await prisma.cashRegister.findUnique({ where: { id: registerId } });
  if (!reg || !reg.isActive) throw new AppError("not_found", 404);
  const mine = await prisma.cashSession.findFirst({ where: { openedById: user.id, status: "OPEN" } });
  if (mine) throw new AppError("cash_session_already_open", 409);
  try {
    return await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, "CS");
      const s = await tx.cashSession.create({ data: { number, registerId, openingBalance, openedById: user.id, shiftAssignmentId: shiftAssignmentId || null } });
      await tx.cashTransaction.create({ data: { sessionId: s.id, type: "OPENING", method: "CASH", amount: openingBalance, userId: user.id } });
      await audit({ userId: user.id, action: "CASH_OPEN", entityType: "CashSession", entityId: s.id, description: `${number} / ${reg.name}`, after: { openingBalance } }, tx);
      return s;
    });
  } catch (e) {
    if (e instanceof Error && e.message.includes("cashsession_one_open_per_register")) throw new AppError("register_in_use", 409);
    if ((e as { code?: string }).code === "P2002") throw new AppError("register_in_use", 409);
    throw e;
  }
}

/** Expected cash = Σ cash-method transactions (opening + sales − refunds − expenses ± movements). */
export async function sessionSummary(sessionId: string) {
  const s = await prisma.cashSession.findUnique({ where: { id: sessionId }, include: { register: true } });
  if (!s) throw new AppError("not_found", 404);
  const groups = await prisma.cashTransaction.groupBy({ by: ["type", "method"], where: { sessionId }, _sum: { amount: true }, _count: true });
  const byType: Record<string, string> = {};
  let expected = ZERO;
  const byMethod: Record<string, string> = {};
  for (const g of groups) {
    const amt = D(g._sum.amount);
    if (g.method === "CASH") {
      expected = expected.plus(amt);
      byType[g.type] = round2(D(byType[g.type]).plus(amt)).toFixed(2);
    }
    if (g.type === "SALE" || g.type === "REFUND") byMethod[g.method] = round2(D(byMethod[g.method]).plus(amt)).toFixed(2);
  }
  return { session: s, expected: round2(expected).toFixed(2), byType, byMethod };
}

export const cashMoveInput = z.object({
  type: z.enum(["DEPOSIT", "WITHDRAWAL"]),
  amount: z.number().positive().max(1e9),
  notes: z.string().min(3).max(300),
  approver: z.object({ username: z.string(), password: z.string() }).nullish(),
});

export async function cashMove(sessionId: string, input: z.infer<typeof cashMoveInput>, user: AuthUser) {
  const s = await prisma.cashSession.findUnique({ where: { id: sessionId } });
  if (!s || s.status !== "OPEN") throw new AppError("cash_session_not_open", 409);
  if (s.openedById !== user.id && !hasPerm(user.permissions, "cash.manage")) throw new AppError("forbidden", 403);
  let approverId: string | null = null;
  if (input.type === "WITHDRAWAL") {
    if (!hasPerm(user.permissions, "cash.withdraw")) approverId = (await verifyApprover(input.approver, "cash.withdraw", user)).id;
    const { expected } = await sessionSummary(sessionId);
    if (D(expected).lessThan(input.amount)) throw new AppError("cash_insufficient", 409, { expected });
  }
  return prisma.$transaction(async (tx) => {
    const t = await tx.cashTransaction.create({
      data: { sessionId, type: input.type, method: "CASH", amount: input.type === "WITHDRAWAL" ? -input.amount : input.amount, notes: input.notes, userId: user.id, approvedById: approverId ?? (input.type === "WITHDRAWAL" ? user.id : null) },
    });
    await audit({ userId: user.id, action: `CASH_${input.type}`, entityType: "CashSession", entityId: sessionId, description: input.notes, after: { amount: input.amount }, approvedById: approverId }, tx);
    return t;
  });
}

export async function closeSession(sessionId: string, counted: number, notes: string | null | undefined, user: AuthUser) {
  const settings = await getSettings();
  const { session, expected } = await sessionSummary(sessionId);
  if (session.status !== "OPEN") throw new AppError("cash_session_not_open", 409);
  if (session.openedById !== user.id && !hasPerm(user.permissions, "cash.manage")) throw new AppError("forbidden", 403);
  const diff = round2(D(counted).minus(expected));
  return prisma.$transaction(async (tx) => {
    const upd = await tx.cashSession.updateMany({
      where: { id: sessionId, status: "OPEN" },
      data: { status: "CLOSED", expectedBalance: expected, countedBalance: counted, difference: diff, closedById: user.id, closedAt: new Date(), notes: notes ?? null },
    });
    if (upd.count === 0) throw new AppError("cash_session_not_open", 409);
    if (settings.notifications.cashDiscrepancy && diff.abs().greaterThanOrEqualTo(settings.notifications.cashDiscrepancyThreshold)) {
      await notifyPermission(tx, "cash.approve", { category: "CASH", titleKey: "notif.cash_discrepancy", params: { number: session.number, diff: diff.toFixed(2) }, link: `/cash-registers/sessions/${sessionId}`, priority: "HIGH", dedupeKey: `CASHDIFF:${sessionId}` });
    }
    await audit({ userId: user.id, action: "CASH_CLOSE", entityType: "CashSession", entityId: sessionId, description: session.number, after: { expected, counted, difference: diff.toFixed(2) } }, tx);
    return { id: sessionId, expected, counted, difference: diff.toFixed(2) };
  });
}

export async function reviewSession(sessionId: string, user: AuthUser, notes?: string | null) {
  const s = await prisma.cashSession.findUnique({ where: { id: sessionId } });
  if (!s || s.status !== "CLOSED") throw new AppError("cash_session_not_closed", 409);
  if (s.closedById === user.id && user.roleKey !== "owner") throw new AppError("approval_self", 403);
  await prisma.cashSession.update({ where: { id: sessionId }, data: { status: "REVIEWED", reviewedById: user.id, reviewedAt: new Date(), notes: notes ? `${s.notes ?? ""}\n[review] ${notes}`.trim() : s.notes } });
  await audit({ userId: user.id, action: "CASH_REVIEW", entityType: "CashSession", entityId: sessionId, description: s.number, after: { difference: s.difference } });
  return { id: sessionId, status: "REVIEWED" };
}
