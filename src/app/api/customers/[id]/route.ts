import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { customerSchema } from "@/server/schemas";
import { audit, diff } from "@/server/audit";
import { AppError } from "@/server/errors";

export const GET = api({ perm: "customers.view" }, async (ctx) => {
  const c = await prisma.customer.findUnique({ where: { id: ctx.params.id }, include: { sales: { orderBy: { createdAt: "desc" }, take: 100, select: { id: true, invoiceNumber: true, createdAt: true, total: true, status: true, returns: { select: { number: true, refundAmount: true, createdAt: true } } } } } });
  if (!c) throw new AppError("not_found", 404);
  return c;
});
export const PATCH = api({ perm: "customers.edit", schema: customerSchema }, async (ctx) => {
  const before = await prisma.customer.findUniqueOrThrow({ where: { id: ctx.params.id } });
  const c = await prisma.customer.update({ where: { id: ctx.params.id }, data: ctx.body });
  const d = diff(before as never, ctx.body as never);
  await audit({ userId: ctx.user.id, action: "CUSTOMER_UPDATE", entityType: "Customer", entityId: c.id, before: d.before, after: d.after });
  return c;
});
