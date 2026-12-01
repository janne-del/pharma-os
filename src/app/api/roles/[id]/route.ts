import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import { assertCanGrant } from "@/server/services/security";

export const PUT = api({ perm: "roles.manage", schema: z.object({ name: z.string().min(1).max(60), nameAr: z.string().min(1).max(60), description: z.string().max(300).nullish(), maxDiscountPercent: z.number().min(0).max(100), permissions: z.array(z.string()) }) }, async (ctx) => {
  const role = await prisma.role.findUnique({ where: { id: ctx.params.id }, include: { permissions: true } });
  if (!role) throw new AppError("not_found", 404);
  if (role.key === "owner") throw new AppError("owner_role_locked", 403);
  if (role.id === ctx.user.roleId) throw new AppError("cannot_modify_self", 403); // users cannot grant themselves permissions
  const perms = ctx.body.permissions.filter((p) => ALL_PERMISSIONS.includes(p));
  const before = role.permissions.map((p) => p.permissionKey);
  assertCanGrant(ctx.user, perms.filter((p) => !before.includes(p)));
  await prisma.$transaction([
    prisma.role.update({ where: { id: role.id }, data: { name: ctx.body.name, nameAr: ctx.body.nameAr, description: ctx.body.description ?? null, maxDiscountPercent: ctx.body.maxDiscountPercent } }),
    prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
    prisma.rolePermission.createMany({ data: perms.map((permissionKey) => ({ roleId: role.id, permissionKey })) }),
  ]);
  await audit({ userId: ctx.user.id, action: "ROLE_PERMISSIONS_CHANGE", entityType: "Role", entityId: role.id, description: role.key, before: { permissions: before, maxDiscount: role.maxDiscountPercent }, after: { added: perms.filter((p) => !before.includes(p)), removed: before.filter((p) => !perms.includes(p)), maxDiscount: ctx.body.maxDiscountPercent } });
  return { ok: true };
});
export const DELETE = api({ perm: "roles.manage" }, async (ctx) => {
  const role = await prisma.role.findUnique({ where: { id: ctx.params.id }, include: { _count: { select: { users: true } } } });
  if (!role) throw new AppError("not_found", 404);
  if (role.isSystem) throw new AppError("system_role", 409);
  if (role._count.users > 0) throw new AppError("in_use", 409);
  await prisma.role.delete({ where: { id: role.id } });
  await audit({ userId: ctx.user.id, action: "ROLE_DELETE", entityType: "Role", entityId: role.id, description: role.key });
  return { ok: true };
});
