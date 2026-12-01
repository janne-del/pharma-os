import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { PERMISSION_CATALOG, ALL_PERMISSIONS } from "@/lib/permissions";
import { assertCanGrant } from "@/server/services/security";

export const GET = api({ perm: ["roles.view", "users.view"] }, async () => {
  const roles = await prisma.role.findMany({ orderBy: { createdAt: "asc" }, include: { permissions: { select: { permissionKey: true } }, _count: { select: { users: true } } } });
  return { roles: roles.map((r) => ({ ...r, permissions: r.permissions.map((p) => p.permissionKey) })), catalog: PERMISSION_CATALOG };
});
export const POST = api({ perm: "roles.manage", schema: z.object({ key: z.string().regex(/^[a-z0-9_]{2,40}$/), name: z.string().min(1).max(60), nameAr: z.string().min(1).max(60), description: z.string().max(300).nullish(), maxDiscountPercent: z.number().min(0).max(100), permissions: z.array(z.string()) }) }, async (ctx) => {
  const perms = ctx.body.permissions.filter((p) => ALL_PERMISSIONS.includes(p));
  assertCanGrant(ctx.user, perms);
  const r = await prisma.role.create({ data: { key: ctx.body.key, name: ctx.body.name, nameAr: ctx.body.nameAr, description: ctx.body.description ?? null, maxDiscountPercent: ctx.body.maxDiscountPercent, permissions: { create: perms.map((permissionKey) => ({ permissionKey })) } } });
  await audit({ userId: ctx.user.id, action: "ROLE_CREATE", entityType: "Role", entityId: r.id, description: r.key, after: { permissions: perms } });
  return r;
});
