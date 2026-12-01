import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notifyPermission } from "@/server/services/notifications";

export const GET = api({ perm: "shifts.view" }, async (ctx) => {
  const rows = await prisma.shiftSwapRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { assignment: { include: { employee: { select: { fullName: true } }, template: { select: { name: true, nameAr: true } } } }, toEmployee: { select: { fullName: true } } } });
  return ctx.can(["shifts.approve", "shifts.manage"]) ? rows : rows.filter((r) => r.requestedById === ctx.user.id || r.assignment.employeeId === ctx.user.employeeId || r.toEmployeeId === ctx.user.employeeId);
});
export const POST = api({ perm: "shifts.view", schema: z.object({ assignmentId: z.string(), toEmployeeId: z.string(), reason: z.string().max(300).nullish() }) }, async (ctx) => {
  const a = await prisma.shiftAssignment.findUnique({ where: { id: ctx.body.assignmentId } });
  if (!a || a.status !== "SCHEDULED") throw new AppError("not_found", 404);
  if (a.employeeId !== ctx.user.employeeId && !ctx.can(["shifts.manage", "shifts.edit"])) throw new AppError("forbidden", 403);
  if (a.employeeId === ctx.body.toEmployeeId) throw new AppError("swap_same_employee", 422);
  const r = await prisma.shiftSwapRequest.create({ data: { assignmentId: a.id, toEmployeeId: ctx.body.toEmployeeId, requestedById: ctx.user.id, reason: ctx.body.reason ?? null } });
  await notifyPermission(prisma, "shifts.approve", { category: "SHIFT", titleKey: "notif.shift_swap", params: {}, link: "/shifts?tab=swaps", dedupeKey: `SWAP:${r.id}` });
  await audit({ userId: ctx.user.id, action: "SHIFT_SWAP_REQUEST", entityType: "ShiftSwapRequest", entityId: r.id, after: ctx.body });
  return r;
});
