import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { assertCanGrant } from "@/server/services/security";
import { ALL_PERMISSIONS } from "@/lib/permissions";

export const GET = api({ perm: "users.view" }, async (ctx) => {
  const u = await prisma.user.findUnique({
    where: { id: ctx.params.id },
    select: { id: true, username: true, email: true, displayName: true, status: true, roleId: true, employeeId: true, locale: true, lastLoginAt: true, createdAt: true, allBranches: true, mfaEnabled: true, failedLoginCount: true, lockedUntil: true, permissions: true, branches: true, role: { include: { permissions: true } } },
  });
  if (!u) throw new AppError("not_found", 404);
  const sessions = await prisma.session.findMany({ where: { userId: u.id, expiresAt: { gt: new Date() } }, select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true } });
  return { ...u, sessions };
});

export const PATCH = api({
  perm: "users.manage",
  schema: z.object({ displayName: z.string().trim().min(2).max(80), email: z.string().trim().email().nullish().or(z.literal("").transform(() => null)), roleId: z.string(), status: z.enum(["ACTIVE", "INACTIVE", "LOCKED"]), employeeId: z.string().nullish(), branchIds: z.array(z.string()).default([]), allBranches: z.boolean().default(false), unlock: z.boolean().optional(), revokeSessions: z.boolean().optional() }),
}, async (ctx) => {
  const target = await prisma.user.findUnique({ where: { id: ctx.params.id }, include: { role: true } });
  if (!target) throw new AppError("not_found", 404);
  const isSelf = target.id === ctx.user.id;
  if (isSelf && (ctx.body.roleId !== target.roleId || ctx.body.status !== target.status || ctx.body.allBranches !== target.allBranches)) throw new AppError("cannot_modify_self", 403);
  if ((target.role.key === "owner" || (await prisma.role.findUnique({ where: { id: ctx.body.roleId } }))?.key === "owner") && ctx.user.roleKey !== "owner") throw new AppError("owner_only", 403);
  if (ctx.body.roleId !== target.roleId) {
    const role = await prisma.role.findUniqueOrThrow({ where: { id: ctx.body.roleId }, include: { permissions: true } });
    assertCanGrant(ctx.user, role.permissions.map((p) => p.permissionKey));
  }
  if (target.role.key === "owner" && ctx.body.status !== "ACTIVE") {
    const owners = await prisma.user.count({ where: { role: { key: "owner" }, status: "ACTIVE" } });
    if (owners <= 1) throw new AppError("last_owner", 409);
  }
  const { branchIds, unlock, revokeSessions, ...data } = ctx.body;
  const u = await prisma.$transaction(async (tx) => {
    await tx.userBranch.deleteMany({ where: { userId: target.id } });
    return tx.user.update({ where: { id: target.id }, data: { ...data, employeeId: data.employeeId || null, ...(unlock ? { lockedUntil: null, failedLoginCount: 0 } : {}), branches: { create: branchIds.map((branchId) => ({ branchId })) } } });
  });
  if (ctx.body.status !== "ACTIVE" || revokeSessions) await prisma.session.deleteMany({ where: { userId: target.id } });
  await audit({ userId: ctx.user.id, action: ctx.body.roleId !== target.roleId ? "USER_ROLE_CHANGE" : "USER_UPDATE", entityType: "User", entityId: target.id, description: target.username, before: { roleId: target.roleId, status: target.status }, after: { roleId: u.roleId, status: u.status, unlock, revokeSessions } });
  return { id: u.id };
});

/** Per-user permission overrides. Users can never change their own permissions. */
export const PUT = api({ perm: "roles.manage", schema: z.object({ overrides: z.array(z.object({ permissionKey: z.string(), granted: z.boolean() })).max(ALL_PERMISSIONS.length) }) }, async (ctx) => {
  if (ctx.params.id === ctx.user.id) throw new AppError("cannot_modify_self", 403);
  const target = await prisma.user.findUnique({ where: { id: ctx.params.id }, include: { role: true, permissions: true } });
  if (!target) throw new AppError("not_found", 404);
  if (target.role.key === "owner" && ctx.user.roleKey !== "owner") throw new AppError("owner_only", 403);
  const valid = new Set(ALL_PERMISSIONS);
  const overrides = ctx.body.overrides.filter((o) => valid.has(o.permissionKey));
  assertCanGrant(ctx.user, overrides.filter((o) => o.granted).map((o) => o.permissionKey));
  await prisma.$transaction([prisma.userPermission.deleteMany({ where: { userId: target.id } }), prisma.userPermission.createMany({ data: overrides.map((o) => ({ ...o, userId: target.id })) })]);
  await audit({ userId: ctx.user.id, action: "USER_PERMISSIONS_CHANGE", entityType: "User", entityId: target.id, description: target.username, before: target.permissions.map((p) => `${p.granted ? "+" : "-"}${p.permissionKey}`), after: overrides.map((p) => `${p.granted ? "+" : "-"}${p.permissionKey}`) });
  return { ok: true };
});
