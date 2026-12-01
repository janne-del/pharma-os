import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";

export const GET = api({ perm: "purchases.view" }, async (ctx) => {
  const r = await prisma.goodsReceipt.findUnique({ where: { id: ctx.params.id }, include: { supplier: true, purchaseOrder: { select: { id: true, number: true } }, items: { include: { medicine: { select: { name: true, nameAr: true, sku: true } }, batch: { select: { id: true } } } } } });
  if (!r || r.branchId !== ctx.branchId) throw new AppError("not_found", 404);
  const ids = [r.receivedById, r.confirmedById].filter(Boolean) as string[];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return { ...r, receivedBy: users.get(r.receivedById), confirmedBy: r.confirmedById ? users.get(r.confirmedById) : null };
});

/** Draft receipts can be cancelled (no stock was touched). */
export const DELETE = api({ perm: "purchases.create" }, async (ctx) => {
  const upd = await prisma.goodsReceipt.updateMany({ where: { id: ctx.params.id, status: "DRAFT", branchId: ctx.branchId }, data: { status: "CANCELLED" } });
  if (upd.count === 0) throw new AppError("receipt_not_draft", 409);
  await audit({ userId: ctx.user.id, action: "RECEIPT_CANCEL", entityType: "GoodsReceipt", entityId: ctx.params.id });
  return { ok: true };
});
