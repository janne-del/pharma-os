import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { sessionSummary } from "@/server/services/cash";

export const GET = api({ perm: "cash.view" }, async (ctx) => {
  const sum = await sessionSummary(ctx.params.id);
  if (sum.session.openedById !== ctx.user.id && !ctx.can(["cash.manage", "cash.approve"])) throw new AppError("forbidden", 403);
  const txns = await prisma.cashTransaction.findMany({ where: { sessionId: ctx.params.id }, orderBy: { createdAt: "asc" } });
  const ids = [...new Set([sum.session.openedById, sum.session.closedById, sum.session.reviewedById, ...txns.map((t) => t.userId)].filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return { ...sum, transactions: txns.map((t) => ({ ...t, user: users.get(t.userId) })), users: Object.fromEntries(users) };
});
