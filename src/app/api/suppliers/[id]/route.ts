import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { supplierSchema } from "@/server/schemas";
import { audit, diff } from "@/server/audit";
import { AppError } from "@/server/errors";
import { supplierBalances } from "@/server/services/purchasing";

export const GET = api({ perm: "suppliers.view" }, async (ctx) => {
  const s = await prisma.supplier.findUnique({
    where: { id: ctx.params.id },
    include: {
      purchaseOrders: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, number: true, status: true, total: true, createdAt: true } },
      receipts: { where: { status: "CONFIRMED" }, orderBy: { confirmedAt: "desc" }, take: 50, select: { id: true, number: true, supplierInvoiceNo: true, totalCost: true, paidAmount: true, confirmedAt: true } },
    },
  });
  if (!s) throw new AppError("not_found", 404);
  const bal = (await supplierBalances([s.id])).get(s.id);
  const prices = await prisma.$queryRaw<{ medicine: string; last_cost: string; min_cost: string; max_cost: string; last_date: Date }[]>`
    SELECT m.name AS medicine, (ARRAY_AGG(ri."unitCost" ORDER BY r."confirmedAt" DESC))[1]::text AS last_cost, MIN(ri."unitCost")::text AS min_cost, MAX(ri."unitCost")::text AS max_cost, MAX(r."confirmedAt") AS last_date
    FROM "GoodsReceiptItem" ri JOIN "GoodsReceipt" r ON r.id = ri."receiptId" JOIN "Medicine" m ON m.id = ri."medicineId"
    WHERE r."supplierId" = ${s.id} AND r.status = 'CONFIRMED' GROUP BY m.id ORDER BY m.name LIMIT 200`;
  const returnsToSupplier = await prisma.supplierTransaction.findMany({ where: { supplierId: s.id, type: "RETURN" }, orderBy: { date: "desc" }, take: 50 });
  return { ...s, balance: bal?.toFixed(2) ?? "0.00", prices, returnsToSupplier };
});
export const PATCH = api({ perm: "suppliers.edit", schema: supplierSchema }, async (ctx) => {
  const before = await prisma.supplier.findUniqueOrThrow({ where: { id: ctx.params.id } });
  const s = await prisma.supplier.update({ where: { id: before.id }, data: ctx.body });
  const d = diff(before as never, ctx.body as never);
  await audit({ userId: ctx.user.id, action: "SUPPLIER_UPDATE", entityType: "Supplier", entityId: s.id, description: s.name, before: d.before, after: d.after });
  return s;
});
export const DELETE = api({ perm: "suppliers.delete" }, async (ctx) => {
  const restore = ctx.query.get("restore") === "1";
  const s = await prisma.supplier.update({ where: { id: ctx.params.id }, data: { status: restore ? "ACTIVE" : "ARCHIVED" } });
  await audit({ userId: ctx.user.id, action: restore ? "SUPPLIER_RESTORE" : "SUPPLIER_ARCHIVE", entityType: "Supplier", entityId: s.id, description: s.name });
  return { ok: true };
});
