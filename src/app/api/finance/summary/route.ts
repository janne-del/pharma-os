import { api } from "@/server/http";
import { financialSummary, resolveRange } from "@/server/services/reports";
import { prisma } from "@/lib/db";

export const GET = api({ perm: "finance.view" }, async (ctx) => {
  const { start, end } = resolveRange({ from: ctx.query.get("from") ?? undefined, to: ctx.query.get("to") ?? undefined });
  const summary = ctx.can("reports.financial") ? await financialSummary(start, end) : null;
  const methods = await prisma.cashTransaction.groupBy({ by: ["method", "type"], where: { createdAt: { gte: start, lt: end }, type: { in: ["SALE", "REFUND"] } }, _sum: { amount: true } });
  const cashTypes = await prisma.cashTransaction.groupBy({ by: ["type"], where: { createdAt: { gte: start, lt: end }, method: "CASH", type: { not: "OPENING" } }, _sum: { amount: true } });
  const supplierPayments = await prisma.supplierTransaction.aggregate({ where: { type: "PAYMENT", date: { gte: start, lt: end } }, _sum: { amount: true } });
  const supplierOutstanding = await prisma.supplierTransaction.aggregate({ _sum: { amount: true } });
  return { summary, methods, cashTypes, supplierPayments: supplierPayments._sum.amount ?? "0", supplierOutstanding: supplierOutstanding._sum.amount ?? "0", range: { from: start, to: end } };
});
