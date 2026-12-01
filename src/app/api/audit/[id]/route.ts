import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";

export const GET = api({ perm: "audit.view" }, async (ctx) => {
  const a = await prisma.auditLog.findUnique({ where: { id: ctx.params.id }, include: { user: { select: { displayName: true, username: true } } } });
  if (!a) throw new AppError("not_found", 404);
  const approver = a.approvedById ? await prisma.user.findUnique({ where: { id: a.approvedById }, select: { displayName: true } }) : null;
  return { ...a, approver: approver?.displayName ?? null };
});
