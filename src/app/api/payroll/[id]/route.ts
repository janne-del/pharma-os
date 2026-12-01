import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { payrollAction } from "@/server/services/hr";

export const GET = api({ perm: "payroll.view" }, async (ctx) => {
  const r = await prisma.payrollRecord.findUnique({ where: { id: ctx.params.id }, include: { employee: true, adjustments: { orderBy: { createdAt: "asc" } } } });
  if (!r) throw new AppError("not_found", 404);
  const ids = [r.createdById, r.approvedById].filter(Boolean) as string[];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  const { notes: _n, ...employee } = r.employee;
  return { ...r, employee, createdBy: users.get(r.createdById), approvedBy: r.approvedById ? users.get(r.approvedById) : null };
});

const PERM = { submit: "payroll.edit", approve: "payroll.approve", reject: "payroll.approve", pay: "payroll.pay", cancel: "payroll.edit" } as const;
export const POST = api({ perm: ["payroll.edit", "payroll.approve", "payroll.pay"], schema: z.object({ action: z.enum(["submit", "approve", "reject", "pay", "cancel"]), paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "WALLET"]).optional(), paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }, async (ctx) => {
  ctx.require(PERM[ctx.body.action]);
  return payrollAction(ctx.params.id, ctx.body.action, ctx.user, ctx.body);
});
