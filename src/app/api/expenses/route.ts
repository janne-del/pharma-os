import { Prisma, ExpenseStatus } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { expenseInput, saveExpense } from "@/server/services/expenses";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "expenses.view" }, async (ctx) => {
  const p = paging(ctx.query, ["date", "amount", "createdAt"], "date");
  const where: Prisma.ExpenseWhereInput = { branchId: ctx.branchId };
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as ExpenseStatus;
  if (ctx.query.get("categoryId")) where.categoryId = ctx.query.get("categoryId")!;
  const from = ctx.query.get("from");
  const to = ctx.query.get("to");
  if (from || to) where.date = { ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}), ...(to ? { lte: new Date(`${to}T00:00:00.000Z`) } : {}) };
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ number: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }];
  const include = { category: { select: { name: true, nameAr: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("expenses.export");
    const all = await prisma.expense.findMany({ where, include, orderBy: { date: "desc" } });
    return exportResponse([{ key: "number", label: "col.number" }, { key: "date", label: "col.date", type: "date" }, { key: "category", label: "col.category" }, { key: "description", label: "col.description" }, { key: "paymentMethod", label: "col.method", type: "status" }, { key: "status", label: "col.status", type: "status" }, { key: "amount", label: "col.amount", type: "money" }], all.map((e) => ({ ...e, date: e.date.toISOString(), category: ctx.user.locale === "ar" ? e.category.nameAr : e.category.name, amount: String(e.amount) })), format, "expenses", ctx.user.locale as Locale);
  }
  const [rows, total, sum] = await Promise.all([prisma.expense.findMany({ where, include, orderBy: p.orderBy, skip: p.skip, take: p.take }), prisma.expense.count({ where }), prisma.expense.aggregate({ where, _sum: { amount: true } })]);
  const ids = [...new Set(rows.flatMap((r) => [r.createdById, r.approvedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return { ...paged(rows.map((r) => ({ ...r, createdBy: users.get(r.createdById), approvedBy: r.approvedById ? users.get(r.approvedById) : null })), total, p), sum: sum._sum.amount ?? "0" };
});
export const POST = api({ perm: "expenses.create", schema: expenseInput }, async (ctx) => saveExpense(ctx.body, ctx.user, ctx.branchId));
