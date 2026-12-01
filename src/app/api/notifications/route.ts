import { z } from "zod";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({}, async (ctx) => {
  const p = paging(ctx.query, ["createdAt"], "createdAt");
  const where = { userId: ctx.user.id, ...(ctx.query.get("unread") === "1" ? { readAt: null } : {}), ...(ctx.query.get("category") ? { category: ctx.query.get("category")! } : {}) };
  const [rows, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], skip: p.skip, take: p.take }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: ctx.user.id, readAt: null } }),
  ]);
  return { ...paged(rows, total, p), unread };
});
export const POST = api({ schema: z.object({ ids: z.array(z.string()).max(500).optional(), all: z.boolean().optional(), unread: z.boolean().optional() }) }, async (ctx) => {
  const where = { userId: ctx.user.id, ...(ctx.body.all ? {} : { id: { in: ctx.body.ids ?? [] } }) };
  const r = await prisma.notification.updateMany({ where, data: { readAt: ctx.body.unread ? null : new Date() } });
  return { updated: r.count };
});
