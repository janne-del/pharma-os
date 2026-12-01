import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";

export const PATCH = api({ perm: "shifts.edit", schema: z.object({ status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]).optional(), notes: z.string().max(300).nullish() }) }, async (ctx) => {
  const before = await prisma.shiftAssignment.findUnique({ where: { id: ctx.params.id } });
  if (!before) throw new AppError("not_found", 404);
  const s = await prisma.shiftAssignment.update({ where: { id: before.id }, data: ctx.body });
  await audit({ userId: ctx.user.id, action: "SHIFT_UPDATE", entityType: "ShiftAssignment", entityId: s.id, before: { status: before.status }, after: ctx.body });
  return s;
});
