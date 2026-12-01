import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { supplierSchema } from "@/server/schemas";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/counter";
import { supplierBalances } from "@/server/services/purchasing";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "suppliers.view" }, async (ctx) => {
  const p = paging(ctx.query, ["name", "createdAt"], "name");
  if (!ctx.query.get("dir")) p.orderBy = { name: "asc" } as never;
  const q = ctx.query.get("q")?.trim();
  const where: Prisma.SupplierWhereInput = { status: (ctx.query.get("status") as "ACTIVE" | "ARCHIVED") || "ACTIVE" };
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { companyName: { contains: q, mode: "insensitive" } }, { code: { equals: q, mode: "insensitive" } }, { phone: { contains: q } }];
  const format = ctx.query.get("format");
  const [rows, total] = await Promise.all([prisma.supplier.findMany({ where, orderBy: p.orderBy, skip: format ? 0 : p.skip, take: format ? 10000 : p.take }), prisma.supplier.count({ where })]);
  const bal = await supplierBalances(rows.map((r) => r.id));
  const out = rows.map((r) => ({ ...r, balance: (bal.get(r.id) ?? new Prisma.Decimal(0)).toFixed(2) }));
  if (format === "csv" || format === "xlsx") {
    ctx.require("suppliers.export");
    return exportResponse([{ key: "code", label: "col.code" }, { key: "name", label: "col.name" }, { key: "companyName", label: "col.company" }, { key: "contactPerson", label: "col.contact" }, { key: "phone", label: "col.phone" }, { key: "email", label: "col.email" }, { key: "paymentTermsDays", label: "col.payment_terms" }, { key: "balance", label: "col.balance", type: "money" }], out, format, "suppliers", ctx.user.locale as Locale);
  }
  return paged(out, total, p);
});
export const POST = api({ perm: "suppliers.create", schema: supplierSchema }, async (ctx) => {
  const s = await prisma.$transaction(async (tx) => {
    const code = (await nextNumber(tx, "SUP", "")).replace("SUP--", "SUP-");
    return tx.supplier.create({ data: { ...ctx.body, code } });
  });
  await audit({ userId: ctx.user.id, action: "SUPPLIER_CREATE", entityType: "Supplier", entityId: s.id, description: s.name, after: ctx.body });
  return s;
});
