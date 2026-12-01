import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { customerSchema } from "@/server/schemas";
import { audit } from "@/server/audit";

export const GET = api({ perm: "customers.view" }, async (ctx) => {
  const p = paging(ctx.query, ["name", "createdAt"], "name");
  if (!ctx.query.get("dir")) p.orderBy = { name: "asc" } as never;
  const q = ctx.query.get("q")?.trim();
  const where: Prisma.CustomerWhereInput = q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {};
  const [rows, total] = await Promise.all([prisma.customer.findMany({ where, orderBy: p.orderBy, skip: p.skip, take: p.take, include: { _count: { select: { sales: true } } } }), prisma.customer.count({ where })]);
  return paged(rows, total, p);
});
export const POST = api({ perm: "customers.create", schema: customerSchema }, async (ctx) => {
  const c = await prisma.customer.create({ data: ctx.body });
  await audit({ userId: ctx.user.id, action: "CUSTOMER_CREATE", entityType: "Customer", entityId: c.id });
  return c;
});
