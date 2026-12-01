import { api } from "@/server/http";
import { getSale } from "@/server/services/sales";
import { AppError } from "@/server/errors";
import { prisma } from "@/lib/db";

export const GET = api({ perm: ["sales.view", "returns.create"] }, async (ctx) => {
  const s = await getSale(ctx.params.id) ?? (await prisma.sale.findUnique({ where: { invoiceNumber: ctx.params.id }, select: { id: true } }).then((x) => (x ? getSale(x.id) : null)));
  if (!s) throw new AppError("not_found", 404);
  if (s.cashierId !== ctx.user.id && !ctx.can(["sales.view_all", "returns.create"])) throw new AppError("forbidden", 403);
  const showCost = ctx.can("reports.financial");
  return { ...s, costTotal: showCost ? s.costTotal : null, items: s.items.map((i) => ({ ...i, unitCost: showCost ? i.unitCost : null })) };
});
