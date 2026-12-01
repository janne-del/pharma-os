import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword, validatePasswordPolicy } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = api({ schema: z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1).max(200) }) }, async (ctx) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
  if (!(await verifyPassword(ctx.body.currentPassword, u.passwordHash))) throw new AppError("invalid_current_password", 422);
  const s = await getSettings();
  const err = validatePasswordPolicy(ctx.body.newPassword, s.security.passwordMinLength);
  if (err) throw new AppError(err, 422, { min: s.security.passwordMinLength });
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(ctx.body.newPassword), mustChangePassword: false, passwordChangedAt: new Date() } });
  // Invalidate all other sessions.
  await prisma.session.deleteMany({ where: { userId: u.id, id: { not: ctx.sessionId } } });
  await audit({ userId: u.id, action: "PASSWORD_CHANGE", entityType: "User", entityId: u.id, ip: ctx.ip });
  return { ok: true };
});
