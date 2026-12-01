import { Prisma } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { startOfToday } from "@/server/services/inventory";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

/** Stock overview per medicine (aggregated from batches). filter: all|low|out|blocked */
export const GET = api({ perm: "inventory.view" }, async (ctx) => {
  const p = paging(ctx.query, ["name", "saleable", "value"], "name");
  const filter = ctx.query.get("filter") ?? "all";
  const q = ctx.query.get("q")?.trim().toLowerCase();
  const cat = ctx.query.get("categoryId");
  const today = startOfToday();
  const showCost = ctx.can("inventory.view_cost");
  const having =
    filter === "low" ? Prisma.sql`WHERE saleable > 0 AND saleable <= reorder` :
    filter === "out" ? Prisma.sql`WHERE saleable = 0` :
    filter === "blocked" ? Prisma.sql`WHERE blocked > 0` : Prisma.empty;
  const base = Prisma.sql`
    SELECT * FROM (
      SELECT m.id, m.sku, m.name, m."nameAr", m.strength, m."dosageForm", c.name AS category, c."nameAr" AS "categoryAr", m."sellingPrice",
        GREATEST(m."reorderLevel", m."minStock") AS reorder, m."maxStock",
        COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status='ACTIVE' AND b."expiryDate" > ${today}),0)::int AS saleable,
        COALESCE(SUM(b."quantityAvailable") FILTER (WHERE NOT (b.status='ACTIVE' AND b."expiryDate" > ${today})),0)::int AS blocked,
        COALESCE(SUM(b."quantityAvailable" * b."purchasePrice") FILTER (WHERE b.status='ACTIVE' AND b."expiryDate" > ${today}),0) AS value,
        COUNT(b.id) FILTER (WHERE b."quantityAvailable" > 0)::int AS batches,
        MIN(b."expiryDate") FILTER (WHERE b."quantityAvailable" > 0 AND b.status='ACTIVE' AND b."expiryDate" > ${today}) AS "nextExpiry"
      FROM "Medicine" m JOIN "MedicineCategory" c ON c.id = m."categoryId"
      LEFT JOIN "Batch" b ON b."medicineId" = m.id AND b."branchId" = ${ctx.branchId}
      WHERE m.status = 'ACTIVE' ${cat ? Prisma.sql`AND m."categoryId" = ${cat}` : Prisma.empty}
        ${q ? Prisma.sql`AND (lower(m.name) LIKE ${"%" + q + "%"} OR lower(coalesce(m."nameAr",'')) LIKE ${"%" + q + "%"} OR lower(m.sku) = ${q} OR m.barcode = ${q})` : Prisma.empty}
      GROUP BY m.id, c.name, c."nameAr") x ${having}`;
  const sortCol = Prisma.raw(`"${p.sort}" ${p.dir === "asc" ? "ASC" : "DESC"}`);
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("inventory.export");
    const all = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`${base} ORDER BY name LIMIT 50000`);
    const cols = [{ key: "sku", label: "col.sku" }, { key: "name", label: "col.medicine" }, { key: "category", label: "col.category" }, { key: "saleable", label: "col.saleable" }, { key: "blocked", label: "col.blocked" }, { key: "reorder", label: "col.reorder_level" }, ...(showCost ? [{ key: "value", label: "col.cost_value", type: "money" }] : [])];
    return exportResponse(cols, all.map((r) => ({ ...r, value: String(r.value) })), format, "inventory", ctx.user.locale as Locale);
  }
  const [rows, cnt] = await Promise.all([
    prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`${base} ORDER BY ${sortCol}, name ASC LIMIT ${p.take} OFFSET ${p.skip}`),
    prisma.$queryRaw<{ c: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS c FROM (${base}) y`),
  ]);
  const [totals] = await prisma.$queryRaw<{ units: bigint; value: Prisma.Decimal }[]>(Prisma.sql`
    SELECT COALESCE(SUM("quantityAvailable"),0) AS units, COALESCE(SUM("quantityAvailable" * "purchasePrice"),0) AS value FROM "Batch" WHERE "branchId" = ${ctx.branchId} AND status='ACTIVE' AND "expiryDate" > ${today}`);
  return { ...paged(rows.map((r) => ({ ...r, value: showCost ? String(r.value) : null })), cnt[0].c, p), summary: { units: Number(totals.units), value: showCost ? String(totals.value) : null } };
});
