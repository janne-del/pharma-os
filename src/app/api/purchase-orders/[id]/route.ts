import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { poInput, savePO, poAction } from "@/server/services/purchasing";

export const GET = api({ perm: "purchase_orders.view" }, async (ctx) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: ctx.params.id },
    include: { supplier: true, items: { include: { medicine: { select: { name: true, nameAr: true, sku: true, strength: true, unit: true } } } }, receipts: { select: { id: true, number: true, status: true, receivedAt: true, totalCost: true } } },
  });
  if (!po || po.branchId !== ctx.branchId) throw new AppError("not_found", 404);
  const ids = [po.createdById, po.approvedById].filter(Boolean) as string[];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return { ...po, createdBy: users.get(po.createdById), approvedBy: po.approvedById ? users.get(po.approvedById) : null };
});
export const PUT = api({ perm: "purchase_orders.edit", schema: poInput }, async (ctx) => savePO(ctx.body, ctx.user, ctx.branchId, ctx.params.id));

const PERM = { submit: "purchase_orders.create", approve: "purchase_orders.approve", reject: "purchase_orders.approve", send: "purchase_orders.edit", cancel: "purchase_orders.edit" } as const;
export const POST = api({ perm: ["purchase_orders.create", "purchase_orders.edit", "purchase_orders.approve"], schema: z.object({ action: z.enum(["submit", "approve", "reject", "send", "cancel"]), reason: z.string().max(300).nullish() }) }, async (ctx) => {
  ctx.require(PERM[ctx.body.action]);
  return poAction(ctx.params.id, ctx.body.action, ctx.user, ctx.body.reason ?? undefined);
});
