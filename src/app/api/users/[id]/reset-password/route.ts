import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { hashPassword, validatePasswordPolicy } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";

/** Admin sets a temporary password; the user must change it at next login. */
export const POST = api({ perm: "users.manage", schema: z.object({ password: z.string().min(1).max(200) }) }, async (ctx) => {
  const target = await prisma.user.findUnique({ where: { id: ctx.params.id }, include: { role: true } });
  if (!target) throw new AppError("not_found", 404);
  if (target.role.key === "owner" && ctx.user.roleKey !== "owner") throw new AppError("owner_only", 403);
  const s = await getSettings();
  const err = validatePasswordPolicy(ctx.body.password, s.security.passwordMinLength);
  if (err) throw new AppError(err, 422, { min: s.security.passwordMinLength });
  await prisma.user.update({ where: { id: target.id }, data: { passwordHash: await hashPassword(ctx.body.password), mustChangePassword: true, failedLoginCount: 0, lockedUntil: null } });
  await prisma.session.deleteMany({ where: { userId: target.id } });
  await audit({ userId: ctx.user.id, action: "USER_PASSWORD_RESET", entityType: "User", entityId: target.id, description: target.username });
  return { ok: true };
});
