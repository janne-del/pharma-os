import { Prisma } from "@prisma/client";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { getSettings } from "@/server/settings";
import { eligibleBatchWhere } from "@/server/services/inventory";

/** Fast POS search: name / Arabic name / generic / brand / SKU / barcode, with saleable stock and FEFO batches. */
export const GET = api({ perm: ["sales.create", "medicines.view"] }, async (ctx) => {
  const q = (ctx.query.get("q") ?? "").trim();
  const categoryId = ctx.query.get("categoryId");
  const idList = (ctx.query.get("ids") ?? "").split(",").filter(Boolean).slice(0, 200);
  if (!q && !categoryId && !idList.length) return [];
  const s = await getSettings();
  const exact = q ? await prisma.medicine.findMany({ where: { status: "ACTIVE", OR: [{ barcode: q }, { sku: { equals: q, mode: "insensitive" } }] }, take: 5 }) : [];
  const like = `%${q.toLowerCase()}%`;
  const fuzzyIds = idList.length ? [] : q
    ? await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM "Medicine" WHERE status = 'ACTIVE' ${categoryId ? Prisma.sql`AND "categoryId" = ${categoryId}` : Prisma.empty} AND (
          lower(name) LIKE ${like} OR lower(coalesce("nameAr",'')) LIKE ${like} OR lower(coalesce("genericName",'')) LIKE ${like} OR lower(coalesce("brandName",'')) LIKE ${like})
        ORDER BY (lower(name) LIKE ${q.toLowerCase() + "%"}) DESC, name LIMIT 25`)
    : await prisma.medicine.findMany({ where: { status: "ACTIVE", categoryId: categoryId ?? undefined }, select: { id: true }, take: 40, orderBy: { name: "asc" } });
  const ids = idList.length ? idList : [...new Set([...exact.map((m) => m.id), ...fuzzyIds.map((r) => r.id)])];
  const meds = await prisma.medicine.findMany({
    where: { id: { in: ids }, status: "ACTIVE" },
    include: {
      category: { select: { name: true, nameAr: true } },
      batches: { where: eligibleBatchWhere(ctx.branchId, s.inventory.blockSaleDaysBeforeExpiry), orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }], select: { id: true, batchNumber: true, expiryDate: true, quantityAvailable: true } },
    },
  });
  const order = new Map(ids.map((id, i) => [id, i]));
  return meds
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    .map((m) => ({
      id: m.id, sku: m.sku, barcode: m.barcode, name: m.name, nameAr: m.nameAr, genericName: m.genericName, brandName: m.brandName, strength: m.strength,
      dosageForm: m.dosageForm, unit: m.unit, sellingPrice: m.sellingPrice, requiresPrescription: m.requiresPrescription, isControlled: m.isControlled,
      category: m.category, stock: m.batches.reduce((a, b) => a + b.quantityAvailable, 0), batches: m.batches, exactMatch: exact.some((e) => e.id === m.id),
    }));
});
