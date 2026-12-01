import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { recordSupplierPayment, supplierPaymentInput } from "@/server/services/purchasing";

export const POST = api({ perm: "suppliers.pay", schema: supplierPaymentInput.omit({ supplierId: true }) }, async (ctx) =>
  prisma.$transaction((tx) => recordSupplierPayment(tx, { ...ctx.body, supplierId: ctx.params.id }, ctx.user, ctx.branchId)),
);
