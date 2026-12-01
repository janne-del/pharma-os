import { z } from "zod";
import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { hashPassword, validatePasswordPolicy } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { assertCanGrant } from "@/server/services/security";

const userSelect = { id: true, username: true, email: true, displayName: true, status: true, roleId: true, employeeId: true, locale: true, lastLoginAt: true, createdAt: true, allBranches: true, mfaEnabled: true, mustChangePassword: true, lockedUntil: true, role: { select: { key: true, name: true, nameAr: true } }, employee: { select: { fullName: true, code: true } }, branches: { select: { branchId: true } } } satisfies Prisma.UserSelect;

export const GET = api({ perm: "users.view" }, async (ctx) => {
  const p = paging(ctx.query, ["displayName", "createdAt", "lastLoginAt"], "displayName");
  if (!ctx.query.get("dir")) p.orderBy = { displayName: "asc" } as never;
  const q = ctx.query.get("q")?.trim();
  const where: Prisma.UserWhereInput = q ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {};
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as never;
  if (ctx.query.get("roleId")) where.roleId = ctx.query.get("roleId")!;
  const [rows, total] = await Promise.all([prisma.user.findMany({ where, select: userSelect, orderBy: p.orderBy, skip: p.skip, take: p.take }), prisma.user.count({ where })]);
  return paged(rows, total, p);
});

export const POST = api({
  perm: "users.manage",
  schema: z.object({ username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/), email: z.string().trim().email().nullish().or(z.literal("").transform(() => null)), displayName: z.string().trim().min(2).max(80), password: z.string().min(1).max(200), roleId: z.string(), employeeId: z.string().nullish(), branchIds: z.array(z.string()).default([]), allBranches: z.boolean().default(false), locale: z.enum(["ar", "en"]).default("ar") }),
}, async (ctx) => {
  const s = await getSettings();
  const err = validatePasswordPolicy(ctx.body.password, s.security.passwordMinLength);
  if (err) throw new AppError(err, 422, { min: s.security.passwordMinLength });
  const role = await prisma.role.findUnique({ where: { id: ctx.body.roleId }, include: { permissions: true } });
  if (!role) throw new AppError("not_found", 404);
  if (role.key === "owner" && ctx.user.roleKey !== "owner") throw new AppError("owner_only", 403);
  assertCanGrant(ctx.user, role.permissions.map((p) => p.permissionKey));
  const { password, branchIds, ...data } = ctx.body;
  const u = await prisma.user.create({ data: { ...data, employeeId: data.employeeId || null, passwordHash: await hashPassword(password), mustChangePassword: true, branches: { create: branchIds.map((branchId) => ({ branchId })) } }, select: userSelect });
  await audit({ userId: ctx.user.id, action: "USER_CREATE", entityType: "User", entityId: u.id, description: u.username, after: { role: role.key, employeeId: data.employeeId } });
  return u;
});
