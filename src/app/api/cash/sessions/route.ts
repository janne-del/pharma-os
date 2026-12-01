import { z } from "zod";
import { Prisma } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { openSession } from "@/server/services/cash";

export const GET = api({ perm: "cash.view" }, async (ctx) => {
  const p = paging(ctx.query, ["openedAt"], "openedAt");
  const where: Prisma.CashSessionWhereInput = { register: { branchId: ctx.branchId } };
  if (!ctx.can(["cash.manage", "cash.approve"])) where.openedById = ctx.user.id;
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as never;
  const r = dateRange(ctx.query);
  if (r) where.openedAt = r;
  const [rows, total] = await Promise.all([prisma.cashSession.findMany({ where, orderBy: { openedAt: "desc" }, skip: p.skip, take: p.take, include: { register: { select: { name: true } } } }), prisma.cashSession.count({ where })]);
  const ids = [...new Set(rows.flatMap((r) => [r.openedById, r.closedById, r.reviewedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return paged(rows.map((r) => ({ ...r, openedBy: users.get(r.openedById), closedBy: r.closedById ? users.get(r.closedById) : null, reviewedBy: r.reviewedById ? users.get(r.reviewedById) : null })), total, p);
});
export const POST = api({ perm: "cash.create", schema: z.object({ registerId: z.string(), openingBalance: z.number().min(0).max(1e8), shiftAssignmentId: z.string().nullish() }) }, async (ctx) => openSession(ctx.body.registerId, ctx.body.openingBalance, ctx.user, ctx.body.shiftAssignmentId));
