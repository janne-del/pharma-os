import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { medicineSchema } from "@/server/schemas";
import { audit } from "@/server/audit";

/**
 * Bulk import. Rows are parsed client-side from CSV/XLSX and validated here row by row.
 * category is matched by English/Arabic name; dryRun=true validates without writing.
 */
const rowSchema = medicineSchema.omit({ categoryId: true, manufacturerId: true }).extend({ category: z.string().min(1), manufacturer: z.string().nullish() });

export const POST = api({ perm: "medicines.import", schema: z.object({ rows: z.array(z.record(z.unknown())).min(1).max(5000), dryRun: z.boolean().default(true) }) }, async (ctx) => {
  const cats = await prisma.medicineCategory.findMany();
  const catMap = new Map(cats.flatMap((c) => [[c.name.toLowerCase(), c.id], [c.nameAr, c.id]]));
  const errors: { row: number; message: string }[] = [];
  const valid: (z.infer<typeof rowSchema> & { categoryId: string })[] = [];
  const skus = new Set<string>();
  ctx.body.rows.forEach((raw, i) => {
    const r = rowSchema.safeParse({ ...raw, requiresPrescription: ["1", "true", "yes", true].includes(raw.requiresPrescription as never), isControlled: ["1", "true", "yes", true].includes(raw.isControlled as never) });
    if (!r.success) return errors.push({ row: i + 2, message: r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
    const categoryId = catMap.get(r.data.category.toLowerCase()) ?? catMap.get(r.data.category);
    if (!categoryId) return errors.push({ row: i + 2, message: `category: ${r.data.category}` });
    if (skus.has(r.data.sku)) return errors.push({ row: i + 2, message: `duplicate sku ${r.data.sku}` });
    skus.add(r.data.sku);
    valid.push({ ...r.data, categoryId });
  });
  const existing = await prisma.medicine.findMany({ where: { OR: [{ sku: { in: valid.map((v) => v.sku) } }, { barcode: { in: valid.map((v) => v.barcode).filter(Boolean) as string[] } }] }, select: { sku: true, barcode: true } });
  const exSku = new Set(existing.map((e) => e.sku));
  const exBc = new Set(existing.map((e) => e.barcode));
  const toCreate = valid.filter((v, i) => {
    if (exSku.has(v.sku) || (v.barcode && exBc.has(v.barcode))) {
      errors.push({ row: i + 2, message: `exists: ${v.sku}` });
      return false;
    }
    return true;
  });
  if (!ctx.body.dryRun && toCreate.length) {
    const mans = await prisma.manufacturer.findMany();
    const manMap = new Map(mans.map((m) => [m.name.toLowerCase(), m.id]));
    await prisma.$transaction(async (tx) => {
      for (const v of toCreate) {
        let manufacturerId: string | null = null;
        if (v.manufacturer) {
          manufacturerId = manMap.get(v.manufacturer.toLowerCase()) ?? null;
          if (!manufacturerId) {
            const m = await tx.manufacturer.create({ data: { name: v.manufacturer } });
            manufacturerId = m.id;
            manMap.set(v.manufacturer.toLowerCase(), m.id);
          }
        }
        const { category: _c, manufacturer: _m, priceChangeReason: _p, ...data } = v;
        await tx.medicine.create({ data: { ...data, manufacturerId } });
      }
    });
    await audit({ userId: ctx.user.id, action: "DATA_IMPORT", entityType: "Medicine", description: `${toCreate.length} medicines`, metadata: { created: toCreate.length, errors: errors.length } });
  }
  return { total: ctx.body.rows.length, valid: toCreate.length, errors, created: ctx.body.dryRun ? 0 : toCreate.length };
});
