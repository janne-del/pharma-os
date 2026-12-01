import { Prisma } from "@prisma/client";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { assignInput, assignShifts, dateOnly } from "@/server/services/hr";

export const GET = api({ perm: "shifts.view" }, async (ctx) => {
  const from = ctx.query.get("from")!;
  const to = ctx.query.get("to")!;
  const where: Prisma.ShiftAssignmentWhereInput = { date: { gte: dateOnly(from), lte: dateOnly(to) } };
  if (ctx.query.get("employeeId")) where.employeeId = ctx.query.get("employeeId")!;
  if (ctx.query.get("includeCancelled") !== "1") where.status = { not: "CANCELLED" };
  // Without manage permission, staff only see their own schedule.
  if (!ctx.can(["shifts.manage", "shifts.create"]) && ctx.user.employeeId) where.employeeId = ctx.user.employeeId;
  return prisma.shiftAssignment.findMany({ where, orderBy: { startAt: "asc" }, include: { employee: { select: { id: true, fullName: true } }, template: { select: { id: true, name: true, nameAr: true, color: true } } }, take: 3000 });
});
export const POST = api({ perm: "shifts.create", schema: assignInput }, async (ctx) => assignShifts(ctx.body, ctx.user));
