import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { medicineSchema } from "@/server/schemas";
import { audit } from "@/server/audit";
import { AppError } from "@/server/errors";
import { startOfToday } from "@/server/services/inventory";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

function medicineWhere(q: URLSearchParams): Prisma.MedicineWhereInput {
  const s = q.get("q")?.trim();
  const where: Prisma.MedicineWhereInput = { status: (q.get("status") as "ACTIVE" | "ARCHIVED") || "ACTIVE" };
  if (q.get("categoryId")) where.categoryId = q.get("categoryId")!;
  if (q.get("manufacturerId")) where.manufacturerId = q.get("manufacturerId")!;
  if (q.get("rx") === "1") where.requiresPrescription = true;
  if (s) {
    where.OR = [
      { name: { contains: s, mode: "insensitive" } }, { nameAr: { contains: s, mode: "insensitive" } }, { genericName: { contains: s, mode: "insensitive" } },
      { brandName: { contains: s, mode: "insensitive" } }, { sku: { equals: s, mode: "insensitive" } }, { barcode: s },
    ];
  }
  return where;
}

export const GET = api({ perm: "medicines.view" }, async (ctx) => {
  const p = paging(ctx.query, ["name", "sku", "sellingPrice", "createdAt", "updatedAt"], "name");
  if (!ctx.query.get("dir")) p.orderBy = { [p.sort]: p.sort === "name" ? "asc" : "desc" };
  const where = medicineWhere(ctx.query);
  const format = ctx.query.get("format");
  const showCost = ctx.can("inventory.view_cost");
  if (format === "csv" || format === "xlsx") {
    ctx.require("medicines.export");
    const all = await prisma.medicine.findMany({ where, include: { category: true, manufacturer: true }, orderBy: { name: "asc" }, take: 50000 });
    const cols = [
      { key: "sku", label: "col.sku" }, { key: "barcode", label: "col.barcode" }, { key: "name", label: "col.name" }, { key: "nameAr", label: "col.name_ar" },
      { key: "genericName", label: "col.generic" }, { key: "brandName", label: "col.brand" }, { key: "category", label: "col.category" }, { key: "manufacturer", label: "col.manufacturer" },
      { key: "strength", label: "col.strength" }, { key: "dosageForm", label: "col.form" }, { key: "unit", label: "col.unit" },
      ...(showCost ? [{ key: "purchasePrice", label: "col.purchase_price", type: "money" }] : []),
      { key: "sellingPrice", label: "col.selling_price", type: "money" }, { key: "reorderLevel", label: "col.reorder_level" }, { key: "minStock", label: "col.min_stock" },
    ];
    await audit({ userId: ctx.user.id, action: "DATA_EXPORT", entityType: "Medicine", metadata: { count: all.length, format } });
    return exportResponse(cols, all.map((m) => ({ ...m, category: m.category.name, manufacturer: m.manufacturer?.name, purchasePrice: String(m.purchasePrice), sellingPrice: String(m.sellingPrice) })), format, "medicines", ctx.user.locale as Locale);
  }
  const [rows, total] = await Promise.all([
    prisma.medicine.findMany({ where, include: { category: { select: { name: true, nameAr: true } }, manufacturer: { select: { name: true } } }, orderBy: p.orderBy, skip: p.skip, take: p.take }),
    prisma.medicine.count({ where }),
  ]);
  const ids = rows.map((r) => r.id);
  const stock = await prisma.batch.groupBy({ by: ["medicineId"], where: { medicineId: { in: ids }, branchId: ctx.branchId, status: "ACTIVE", expiryDate: { gt: startOfToday() } }, _sum: { quantityAvailable: true } });
  const sm = new Map(stock.map((s) => [s.medicineId, s._sum.quantityAvailable ?? 0]));
  return paged(rows.map((r) => ({ ...r, purchasePrice: showCost ? r.purchasePrice : null, stock: sm.get(r.id) ?? 0 })), total, p);
});

export const POST = api({ perm: "medicines.create", schema: medicineSchema }, async (ctx) => {
  const { priceChangeReason: _r, ...data } = ctx.body;
  // Duplicate detection: same barcode / SKU (unique) or same name+strength+form.
  const dup = await prisma.medicine.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, strength: data.strength, dosageForm: data.dosageForm, status: "ACTIVE" } });
  if (dup) throw new AppError("medicine_duplicate", 409, { name: dup.name, sku: dup.sku });
  const m = await prisma.medicine.create({ data });
  await audit({ userId: ctx.user.id, action: "MEDICINE_CREATE", entityType: "Medicine", entityId: m.id, description: m.name, after: data, ip: ctx.ip });
  return m;
});
