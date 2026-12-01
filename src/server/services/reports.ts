import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "../errors";
import { startOfToday, addDays } from "./inventory";

/**
 * Accounting definitions used consistently across the dashboard and reports:
 *   Gross sales   = Σ qty × unit price of non-voided sales
 *   Discounts     = Σ discounts granted on those sales
 *   Net sales     = Gross sales − Discounts − Refunds (returns)
 *   COGS          = Σ batch unit cost × (qty sold − qty returned to saleable stock)
 *   Gross profit  = Net sales − COGS ;  Gross margin = Gross profit / Net sales
 *   Net operating = Gross profit − Paid/approved expenses − Paid payroll   (cash-basis approximation)
 */

export type ColType = "text" | "money" | "int" | "date" | "datetime" | "percent" | "status";
export type Col = { key: string; label: string; type: ColType; total?: boolean };
export type Filters = { from?: string; to?: string; employeeId?: string; supplierId?: string; categoryId?: string; medicineId?: string; method?: string; status?: string; branchId?: string };
type Def = { perm: string; group: string; columns: Col[]; run: (f: Filters & { start: Date; end: Date; ds: string; de: string }) => Promise<Record<string, unknown>[]> };

const S = Prisma.sql;
const opt = (cond: unknown, frag: Prisma.Sql) => (cond ? frag : Prisma.empty);
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

function saleFilters(f: Filters, alias = "s") {
  const a = Prisma.raw(`"${alias}"`);
  return S`${opt(f.employeeId, S` AND ${a}."cashierId" = ${f.employeeId}`)}${opt(f.branchId, S` AND ${a}."branchId" = ${f.branchId}`)}`;
}

const defs: Record<string, Def> = {
  // ─── Sales ───
  sales_daily: {
    perm: "reports.view", group: "sales",
    columns: [
      { key: "day", label: "col.date", type: "date" }, { key: "invoices", label: "col.invoices", type: "int", total: true },
      { key: "gross", label: "col.gross_sales", type: "money", total: true }, { key: "discounts", label: "col.discounts", type: "money", total: true },
      { key: "net", label: "col.net_sales", type: "money", total: true }, { key: "avg", label: "col.avg_invoice", type: "money" },
    ],
    run: async (f) => (await prisma.$queryRaw<Record<string, unknown>[]>(S`
      SELECT to_char(date_trunc('day', s."createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS invoices, SUM(s.subtotal) AS gross,
             SUM(s."discountTotal") AS discounts, SUM(s.total) AS net, ROUND(AVG(s.total), 2) AS avg
      FROM "Sale" s WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
      GROUP BY 1 ORDER BY 1`)),
  },
  sales_by_employee: {
    perm: "reports.view", group: "sales",
    columns: [{ key: "name", label: "col.employee", type: "text" }, { key: "invoices", label: "col.invoices", type: "int", total: true }, { key: "items", label: "col.units", type: "int", total: true }, { key: "discounts", label: "col.discounts", type: "money", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT u."displayName" AS name, COUNT(DISTINCT s.id)::int AS invoices, COALESCE(SUM(si.quantity),0)::int AS items,         (SELECT SUM(s2."discountTotal") FROM "Sale" s2 WHERE s2."cashierId" = u.id AND s2.status <> 'VOIDED' AND s2."createdAt" >= ${f.start} AND s2."createdAt" < ${f.end}) AS discounts,
        (SELECT SUM(s2.total) FROM "Sale" s2 WHERE s2."cashierId" = u.id AND s2.status <> 'VOIDED' AND s2."createdAt" >= ${f.start} AND s2."createdAt" < ${f.end}) AS net
      FROM "Sale" s JOIN "User" u ON u.id = s."cashierId" JOIN "SaleItem" si ON si."saleId" = s.id
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
      GROUP BY u.id ORDER BY net DESC NULLS LAST`),
  },
  sales_by_medicine: {
    perm: "reports.view", group: "sales",
    columns: [{ key: "name", label: "col.medicine", type: "text" }, { key: "category", label: "col.category", type: "text" }, { key: "qty", label: "col.units", type: "int", total: true }, { key: "returned", label: "col.returned", type: "int", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.name, c.name AS category, SUM(si.quantity)::int AS qty, SUM(si."returnedQuantity")::int AS returned, SUM(si."lineTotal") AS net
      FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId" JOIN "MedicineCategory" c ON c.id = m."categoryId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
        ${opt(f.categoryId, S` AND m."categoryId" = ${f.categoryId}`)} ${opt(f.medicineId, S` AND m.id = ${f.medicineId}`)}
      GROUP BY m.id, c.name ORDER BY net DESC`),
  },
  sales_by_category: {
    perm: "reports.view", group: "sales",
    columns: [{ key: "category", label: "col.category", type: "text" }, { key: "qty", label: "col.units", type: "int", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT c.name AS category, SUM(si.quantity)::int AS qty, SUM(si."lineTotal") AS net
      FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId" JOIN "MedicineCategory" c ON c.id = m."categoryId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
      GROUP BY c.id ORDER BY net DESC`),
  },
  sales_by_payment: {
    perm: "reports.view", group: "sales",
    columns: [{ key: "method", label: "col.method", type: "status" }, { key: "count", label: "col.count", type: "int", total: true }, { key: "amount", label: "col.amount", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT p.method::text AS method, COUNT(*)::int AS count, SUM(p.amount - CASE WHEN p.method = 'CASH' THEN s."changeDue" ELSE 0 END) AS amount
      FROM "SalePayment" p JOIN "Sale" s ON s.id = p."saleId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)} ${opt(f.method, S` AND p.method::text = ${f.method}`)}
      GROUP BY p.method ORDER BY amount DESC`),
  },
  sales_by_hour: {
    perm: "reports.view", group: "sales",
    columns: [{ key: "hour", label: "col.hour", type: "text" }, { key: "invoices", label: "col.invoices", type: "int", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT lpad(EXTRACT(HOUR FROM s."createdAt")::text, 2, '0') || ':00' AS hour, COUNT(*)::int AS invoices, SUM(s.total) AS net
      FROM "Sale" s WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
      GROUP BY 1 ORDER BY 1`),
  },
  // ─── Profit ───
  profit_by_period: {
    perm: "reports.financial", group: "profit",
    columns: [{ key: "day", label: "col.date", type: "date" }, { key: "net", label: "col.net_sales", type: "money", total: true }, { key: "refunds", label: "col.refunds", type: "money", total: true }, { key: "cogs", label: "col.cogs", type: "money", total: true }, { key: "profit", label: "col.gross_profit", type: "money", total: true }, { key: "margin", label: "col.margin", type: "percent" }],
    run: async (f) => {
      const rows = await prisma.$queryRaw<{ day: string; net: Prisma.Decimal; cogs: Prisma.Decimal }[]>(S`
        SELECT to_char(date_trunc('day', s."createdAt"), 'YYYY-MM-DD') AS day, SUM(si."lineTotal") AS net,
               SUM(si."unitCost" * si.quantity) AS cogs
        FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId"
        WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)} GROUP BY 1 ORDER BY 1`);
      const rets = await prisma.$queryRaw<{ day: string; refunds: Prisma.Decimal; cost_back: Prisma.Decimal }[]>(S`
        SELECT to_char(date_trunc('day', r."createdAt"), 'YYYY-MM-DD') AS day, SUM(ri."refundAmount") AS refunds,
               SUM(CASE WHEN ri.restocked THEN si."unitCost" * ri.quantity ELSE 0 END) AS cost_back
        FROM "ReturnItem" ri JOIN "Return" r ON r.id = ri."returnId" JOIN "SaleItem" si ON si.id = ri."saleItemId"
        WHERE r."createdAt" >= ${f.start} AND r."createdAt" < ${f.end} GROUP BY 1`);
      const rmap = new Map(rets.map((r) => [r.day, r]));
      const days = new Set([...rows.map((r) => r.day), ...rets.map((r) => r.day)]);
      return [...days].sort().map((day) => {
        const r = rows.find((x) => x.day === day);
        const rr = rmap.get(day);
        const net = num(r?.net) - num(rr?.refunds);
        const cogs = num(r?.cogs) - num(rr?.cost_back);
        const profit = net - cogs;
        return { day, net: num(r?.net).toFixed(2), refunds: num(rr?.refunds).toFixed(2), cogs: cogs.toFixed(2), profit: profit.toFixed(2), margin: net ? ((profit / net) * 100).toFixed(1) : "0" };
      });
    },
  },
  profit_by_medicine: {
    perm: "reports.financial", group: "profit",
    columns: [{ key: "name", label: "col.medicine", type: "text" }, { key: "qty", label: "col.units", type: "int", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }, { key: "cogs", label: "col.cogs", type: "money", total: true }, { key: "profit", label: "col.gross_profit", type: "money", total: true }, { key: "margin", label: "col.margin", type: "percent" }],
    run: async (f) => (await prisma.$queryRaw<Record<string, unknown>[]>(S`
      SELECT m.name, SUM(si.quantity - si."returnedQuantity")::int AS qty,
        SUM(si."lineTotal" * (si.quantity - si."returnedQuantity") / si.quantity) AS net,
        SUM(si."unitCost" * (si.quantity - si."returnedQuantity")) AS cogs
      FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)} ${opt(f.categoryId, S` AND m."categoryId" = ${f.categoryId}`)}
      GROUP BY m.id ORDER BY 3 DESC`)).map((r) => withProfit(r)),
  },
  profit_by_category: {
    perm: "reports.financial", group: "profit",
    columns: [{ key: "category", label: "col.category", type: "text" }, { key: "net", label: "col.net_sales", type: "money", total: true }, { key: "cogs", label: "col.cogs", type: "money", total: true }, { key: "profit", label: "col.gross_profit", type: "money", total: true }, { key: "margin", label: "col.margin", type: "percent" }],
    run: async (f) => (await prisma.$queryRaw<Record<string, unknown>[]>(S`
      SELECT c.name AS category, SUM(si."lineTotal" * (si.quantity - si."returnedQuantity") / si.quantity) AS net, SUM(si."unitCost" * (si.quantity - si."returnedQuantity")) AS cogs
      FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId" JOIN "MedicineCategory" c ON c.id = m."categoryId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${f.start} AND s."createdAt" < ${f.end} ${saleFilters(f)}
      GROUP BY c.id ORDER BY 2 DESC`)).map((r) => withProfit(r)),
  },
  // ─── Inventory ───
  inventory_current: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "sku", label: "col.sku", type: "text" }, { key: "name", label: "col.medicine", type: "text" }, { key: "category", label: "col.category", type: "text" }, { key: "saleable", label: "col.saleable", type: "int", total: true }, { key: "blocked", label: "col.blocked", type: "int", total: true }, { key: "reorder", label: "col.reorder_level", type: "int" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.sku, m.name, c.name AS category,
        COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status='ACTIVE' AND b."expiryDate" > ${startOfToday()}),0)::int AS saleable,
        COALESCE(SUM(b."quantityAvailable") FILTER (WHERE NOT (b.status='ACTIVE' AND b."expiryDate" > ${startOfToday()})),0)::int AS blocked,
        GREATEST(m."reorderLevel", m."minStock") AS reorder
      FROM "Medicine" m JOIN "MedicineCategory" c ON c.id = m."categoryId" LEFT JOIN "Batch" b ON b."medicineId" = m.id ${opt(f.branchId, S` AND b."branchId" = ${f.branchId}`)}
      WHERE m.status = 'ACTIVE' ${opt(f.categoryId, S` AND m."categoryId" = ${f.categoryId}`)}
      GROUP BY m.id, c.name ORDER BY m.name`),
  },
  inventory_valuation: {
    perm: "reports.financial", group: "inventory",
    columns: [{ key: "name", label: "col.medicine", type: "text" }, { key: "qty", label: "col.quantity", type: "int", total: true }, { key: "cost_value", label: "col.cost_value", type: "money", total: true }, { key: "retail_value", label: "col.retail_value", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.name, SUM(b."quantityAvailable")::int AS qty, SUM(b."quantityAvailable" * b."purchasePrice") AS cost_value, SUM(b."quantityAvailable" * m."sellingPrice") AS retail_value
      FROM "Batch" b JOIN "Medicine" m ON m.id = b."medicineId"
      WHERE b."quantityAvailable" > 0 AND b.status = 'ACTIVE' ${opt(f.branchId, S` AND b."branchId" = ${f.branchId}`)} ${opt(f.categoryId, S` AND m."categoryId" = ${f.categoryId}`)}
      GROUP BY m.id ORDER BY cost_value DESC`),
  },
  inventory_low_stock: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "name", label: "col.medicine", type: "text" }, { key: "stock", label: "col.saleable", type: "int" }, { key: "reorder", label: "col.reorder_level", type: "int" }, { key: "shortfall", label: "col.shortfall", type: "int", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT * FROM (SELECT m.name, COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status='ACTIVE' AND b."expiryDate" > ${startOfToday()}),0)::int AS stock,
        GREATEST(m."reorderLevel", m."minStock") AS reorder
      FROM "Medicine" m LEFT JOIN "Batch" b ON b."medicineId" = m.id ${opt(f.branchId, S` AND b."branchId" = ${f.branchId}`)} WHERE m.status='ACTIVE' GROUP BY m.id) x
      CROSS JOIN LATERAL (SELECT (x.reorder - x.stock) AS shortfall) y
      WHERE x.stock <= x.reorder AND x.stock > 0 ORDER BY shortfall DESC`),
  },
  inventory_out_of_stock: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "sku", label: "col.sku", type: "text" }, { key: "name", label: "col.medicine", type: "text" }, { key: "last_sale", label: "col.last_sale", type: "datetime" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.sku, m.name, (SELECT MAX(s."createdAt") FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" WHERE si."medicineId" = m.id) AS last_sale
      FROM "Medicine" m LEFT JOIN "Batch" b ON b."medicineId" = m.id AND b.status='ACTIVE' AND b."expiryDate" > ${startOfToday()} ${opt(f.branchId, S` AND b."branchId" = ${f.branchId}`)}
      WHERE m.status='ACTIVE' GROUP BY m.id HAVING COALESCE(SUM(b."quantityAvailable"),0) = 0 ORDER BY m.name`),
  },
  stock_movements: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "createdAt", label: "col.date", type: "datetime" }, { key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "type", label: "col.type", type: "status" }, { key: "quantity", label: "col.quantity", type: "int", total: true }, { key: "previousQty", label: "col.previous", type: "int" }, { key: "newQty", label: "col.new", type: "int" }, { key: "user", label: "col.user", type: "text" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT mv."createdAt", m.name AS medicine, b."batchNumber" AS batch, mv.type::text AS type, mv.quantity, mv."previousQty", mv."newQty", u."displayName" AS "user"
      FROM "InventoryMovement" mv JOIN "Medicine" m ON m.id = mv."medicineId" JOIN "Batch" b ON b.id = mv."batchId" LEFT JOIN "User" u ON u.id = mv."userId"
      WHERE mv."createdAt" >= ${f.start} AND mv."createdAt" < ${f.end} ${opt(f.medicineId, S` AND mv."medicineId" = ${f.medicineId}`)} ${opt(f.status, S` AND mv.type::text = ${f.status}`)} ${opt(f.employeeId, S` AND mv."userId" = ${f.employeeId}`)}
      ORDER BY mv."createdAt" DESC LIMIT 5000`),
  },
  batch_inventory: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "expiry", label: "col.expiry", type: "date" }, { key: "status", label: "col.status", type: "status" }, { key: "received", label: "col.received", type: "int", total: true }, { key: "available", label: "col.available", type: "int", total: true }, { key: "value", label: "col.cost_value", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.name AS medicine, b."batchNumber" AS batch, b."expiryDate" AS expiry, b.status::text AS status, b."quantityReceived" AS received, b."quantityAvailable" AS available, b."quantityAvailable" * b."purchasePrice" AS value
      FROM "Batch" b JOIN "Medicine" m ON m.id = b."medicineId" WHERE b."quantityAvailable" > 0 ${opt(f.status, S` AND b.status::text = ${f.status}`)} ${opt(f.medicineId, S` AND b."medicineId" = ${f.medicineId}`)} ${opt(f.branchId, S` AND b."branchId" = ${f.branchId}`)}
      ORDER BY b."expiryDate"`),
  },
  expiry: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "expiry", label: "col.expiry", type: "date" }, { key: "days", label: "col.days_left", type: "int" }, { key: "available", label: "col.available", type: "int", total: true }, { key: "value", label: "col.cost_value", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT m.name AS medicine, b."batchNumber" AS batch, b."expiryDate" AS expiry, (b."expiryDate" - CURRENT_DATE)::int AS days, b."quantityAvailable" AS available, b."quantityAvailable" * b."purchasePrice" AS value
      FROM "Batch" b JOIN "Medicine" m ON m.id = b."medicineId"
      WHERE b."quantityAvailable" > 0 AND b."expiryDate" > CURRENT_DATE AND b."expiryDate" <= ${f.to ? f.end : addDays(startOfToday(), 90)} ORDER BY b."expiryDate"`),
  },
  expired: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "expiry", label: "col.expiry", type: "date" }, { key: "available", label: "col.available", type: "int", total: true }, { key: "value", label: "col.cost_value", type: "money", total: true }],
    run: () => prisma.$queryRaw(S`
      SELECT m.name AS medicine, b."batchNumber" AS batch, b."expiryDate" AS expiry, b."quantityAvailable" AS available, b."quantityAvailable" * b."purchasePrice" AS value
      FROM "Batch" b JOIN "Medicine" m ON m.id = b."medicineId" WHERE b."quantityAvailable" > 0 AND b."expiryDate" <= CURRENT_DATE ORDER BY b."expiryDate"`),
  },
  damaged: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "createdAt", label: "col.date", type: "datetime" }, { key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "type", label: "col.type", type: "status" }, { key: "qty", label: "col.quantity", type: "int", total: true }, { key: "value", label: "col.cost_value", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT mv."createdAt", m.name AS medicine, b."batchNumber" AS batch, mv.type::text AS type, -mv.quantity AS qty, -mv.quantity * mv."unitCost" AS value
      FROM "InventoryMovement" mv JOIN "Medicine" m ON m.id = mv."medicineId" JOIN "Batch" b ON b.id = mv."batchId"
      WHERE mv.type IN ('DAMAGE','EXPIRY_REMOVAL') AND mv."createdAt" >= ${f.start} AND mv."createdAt" < ${f.end} ORDER BY mv."createdAt" DESC`),
  },
  reconciliation: {
    perm: "reports.view", group: "inventory",
    columns: [{ key: "medicine", label: "col.medicine", type: "text" }, { key: "batch", label: "col.batch", type: "text" }, { key: "available", label: "col.available", type: "int" }, { key: "ledger", label: "col.ledger_qty", type: "int" }, { key: "difference", label: "col.difference", type: "int", total: true }],
    run: () => prisma.$queryRaw(S`
      SELECT m.name AS medicine, b."batchNumber" AS batch, b."quantityAvailable" AS available, COALESCE(SUM(mv.quantity),0)::int AS ledger, (b."quantityAvailable" - COALESCE(SUM(mv.quantity),0))::int AS difference
      FROM "Batch" b JOIN "Medicine" m ON m.id = b."medicineId" LEFT JOIN "InventoryMovement" mv ON mv."batchId" = b.id
      GROUP BY b.id, m.name ORDER BY ABS(b."quantityAvailable" - COALESCE(SUM(mv.quantity),0)) DESC, m.name LIMIT 2000`),
  },
  // ─── Purchases & suppliers ───
  purchases_by_supplier: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "supplier", label: "col.supplier", type: "text" }, { key: "receipts", label: "col.receipts", type: "int", total: true }, { key: "units", label: "col.units", type: "int", total: true }, { key: "total", label: "col.total", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT sp.name AS supplier, COUNT(DISTINCT r.id)::int AS receipts, SUM(ri.quantity)::int AS units, SUM(ri.quantity * ri."unitCost") AS total
      FROM "GoodsReceipt" r JOIN "Supplier" sp ON sp.id = r."supplierId" JOIN "GoodsReceiptItem" ri ON ri."receiptId" = r.id
      WHERE r.status = 'CONFIRMED' AND r."confirmedAt" >= ${f.start} AND r."confirmedAt" < ${f.end} ${opt(f.supplierId, S` AND r."supplierId" = ${f.supplierId}`)}
      GROUP BY sp.id ORDER BY total DESC`),
  },
  purchases_by_period: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "month", label: "col.month", type: "text" }, { key: "receipts", label: "col.receipts", type: "int", total: true }, { key: "total", label: "col.total", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT to_char(date_trunc('month', r."confirmedAt"), 'YYYY-MM') AS month, COUNT(*)::int AS receipts, SUM(r."totalCost") AS total
      FROM "GoodsReceipt" r WHERE r.status = 'CONFIRMED' AND r."confirmedAt" >= ${f.start} AND r."confirmedAt" < ${f.end} ${opt(f.supplierId, S` AND r."supplierId" = ${f.supplierId}`)} GROUP BY 1 ORDER BY 1`),
  },
  purchase_prices: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "date", label: "col.date", type: "datetime" }, { key: "medicine", label: "col.medicine", type: "text" }, { key: "supplier", label: "col.supplier", type: "text" }, { key: "unit_cost", label: "col.unit_cost", type: "money" }, { key: "quantity", label: "col.quantity", type: "int" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT r."confirmedAt" AS date, m.name AS medicine, sp.name AS supplier, ri."unitCost" AS unit_cost, ri.quantity
      FROM "GoodsReceiptItem" ri JOIN "GoodsReceipt" r ON r.id = ri."receiptId" JOIN "Medicine" m ON m.id = ri."medicineId" JOIN "Supplier" sp ON sp.id = r."supplierId"
      WHERE r.status='CONFIRMED' AND r."confirmedAt" >= ${f.start} AND r."confirmedAt" < ${f.end} ${opt(f.medicineId, S` AND ri."medicineId" = ${f.medicineId}`)} ${opt(f.supplierId, S` AND r."supplierId" = ${f.supplierId}`)}
      ORDER BY m.name, r."confirmedAt" DESC`),
  },
  po_history: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "number", label: "col.number", type: "text" }, { key: "createdAt", label: "col.date", type: "datetime" }, { key: "supplier", label: "col.supplier", type: "text" }, { key: "status", label: "col.status", type: "status" }, { key: "total", label: "col.total", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT po.number, po."createdAt", sp.name AS supplier, po.status::text AS status, po.total FROM "PurchaseOrder" po JOIN "Supplier" sp ON sp.id = po."supplierId"
      WHERE po."createdAt" >= ${f.start} AND po."createdAt" < ${f.end} ${opt(f.status, S` AND po.status::text = ${f.status}`)} ${opt(f.supplierId, S` AND po."supplierId" = ${f.supplierId}`)} ORDER BY po."createdAt" DESC`),
  },
  received_goods: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "number", label: "col.number", type: "text" }, { key: "confirmedAt", label: "col.date", type: "datetime" }, { key: "supplier", label: "col.supplier", type: "text" }, { key: "invoice", label: "col.supplier_invoice", type: "text" }, { key: "damaged", label: "col.damaged", type: "int", total: true }, { key: "total", label: "col.total", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT r.number, r."confirmedAt", sp.name AS supplier, r."supplierInvoiceNo" AS invoice, (SELECT COALESCE(SUM("damagedQuantity"),0)::int FROM "GoodsReceiptItem" WHERE "receiptId" = r.id) AS damaged, r."totalCost" AS total
      FROM "GoodsReceipt" r JOIN "Supplier" sp ON sp.id = r."supplierId" WHERE r.status='CONFIRMED' AND r."confirmedAt" >= ${f.start} AND r."confirmedAt" < ${f.end} ORDER BY r."confirmedAt" DESC`),
  },
  pending_orders: {
    perm: "reports.view", group: "purchases",
    columns: [{ key: "number", label: "col.number", type: "text" }, { key: "supplier", label: "col.supplier", type: "text" }, { key: "status", label: "col.status", type: "status" }, { key: "expected", label: "col.expected_date", type: "date" }, { key: "total", label: "col.total", type: "money", total: true }],
    run: () => prisma.$queryRaw(S`
      SELECT po.number, sp.name AS supplier, po.status::text AS status, po."expectedDate" AS expected, po.total FROM "PurchaseOrder" po JOIN "Supplier" sp ON sp.id = po."supplierId"
      WHERE po.status IN ('PENDING_APPROVAL','APPROVED','SENT','PARTIALLY_RECEIVED') ORDER BY po."expectedDate" NULLS LAST`),
  },
  supplier_balances: {
    perm: "reports.view", group: "suppliers",
    columns: [{ key: "supplier", label: "col.supplier", type: "text" }, { key: "invoiced", label: "col.invoiced", type: "money", total: true }, { key: "paid", label: "col.paid", type: "money", total: true }, { key: "balance", label: "col.balance", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT sp.name AS supplier, COALESCE(SUM(t.amount) FILTER (WHERE t.amount > 0),0) AS invoiced, COALESCE(-SUM(t.amount) FILTER (WHERE t.amount < 0),0) AS paid, COALESCE(SUM(t.amount),0) AS balance
      FROM "Supplier" sp LEFT JOIN "SupplierTransaction" t ON t."supplierId" = sp.id WHERE sp.status='ACTIVE' ${opt(f.supplierId, S` AND sp.id = ${f.supplierId}`)} GROUP BY sp.id ORDER BY balance DESC`),
  },
  supplier_payments: {
    perm: "reports.view", group: "suppliers",
    columns: [{ key: "date", label: "col.date", type: "datetime" }, { key: "supplier", label: "col.supplier", type: "text" }, { key: "method", label: "col.method", type: "status" }, { key: "reference", label: "col.reference", type: "text" }, { key: "amount", label: "col.amount", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT t.date, sp.name AS supplier, t.method, t.reference, -t.amount AS amount FROM "SupplierTransaction" t JOIN "Supplier" sp ON sp.id = t."supplierId"
      WHERE t.type='PAYMENT' AND t.date >= ${f.start} AND t.date < ${f.end} ${opt(f.supplierId, S` AND t."supplierId" = ${f.supplierId}`)} ORDER BY t.date DESC`),
  },
  // ─── Employees ───
  attendance: {
    perm: "reports.employee", group: "employees",
    columns: [{ key: "date", label: "col.date", type: "date" }, { key: "employee", label: "col.employee", type: "text" }, { key: "status", label: "col.status", type: "status" }, { key: "checkIn", label: "col.check_in", type: "datetime" }, { key: "checkOut", label: "col.check_out", type: "datetime" }, { key: "late", label: "col.late_minutes", type: "int", total: true }, { key: "hours", label: "col.hours", type: "text" }],
    run: async (f) => (await prisma.$queryRaw<Record<string, unknown>[]>(S`
      SELECT a.date, e."fullName" AS employee, a.status::text AS status, a."checkIn", a."checkOut", a."lateMinutes" AS late, a."workedMinutes" AS wm
      FROM "AttendanceRecord" a JOIN "Employee" e ON e.id = a."employeeId" WHERE a.date >= ${f.ds}::date AND a.date < ${f.de}::date ${opt(f.employeeId, S` AND a."employeeId" = ${f.employeeId}`)} ORDER BY a.date DESC, e."fullName"`)).map((r) => ({ ...r, hours: (num(r.wm) / 60).toFixed(2) })),
  },
  working_hours: {
    perm: "reports.employee", group: "employees",
    columns: [{ key: "employee", label: "col.employee", type: "text" }, { key: "days", label: "col.days_present", type: "int", total: true }, { key: "absent", label: "col.absent", type: "int", total: true }, { key: "late", label: "col.late_minutes", type: "int", total: true }, { key: "hours", label: "col.hours", type: "text" }],
    run: async (f) => (await prisma.$queryRaw<Record<string, unknown>[]>(S`
      SELECT e."fullName" AS employee, COUNT(*) FILTER (WHERE a."checkIn" IS NOT NULL)::int AS days, COUNT(*) FILTER (WHERE a.status='ABSENT')::int AS absent, SUM(a."lateMinutes")::int AS late, SUM(a."workedMinutes")::int AS wm
      FROM "AttendanceRecord" a JOIN "Employee" e ON e.id = a."employeeId" WHERE a.date >= ${f.ds}::date AND a.date < ${f.de}::date GROUP BY e.id ORDER BY e."fullName"`)).map((r) => ({ ...r, hours: (num(r.wm) / 60).toFixed(2) })),
  },
  employee_activity: {
    perm: "reports.employee", group: "employees",
    columns: [{ key: "user", label: "col.user", type: "text" }, { key: "sales", label: "col.invoices", type: "int", total: true }, { key: "net", label: "col.net_sales", type: "money", total: true }, { key: "voids", label: "col.voids", type: "int", total: true }, { key: "returns", label: "col.returns", type: "int", total: true }, { key: "refunds", label: "col.refunds", type: "money", total: true }, { key: "adjustments", label: "col.adjustments", type: "int", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT u."displayName" AS "user",
        (SELECT COUNT(*)::int FROM "Sale" s WHERE s."cashierId"=u.id AND s.status<>'VOIDED' AND s."createdAt">=${f.start} AND s."createdAt"<${f.end}) AS sales,
        (SELECT COALESCE(SUM(total),0) FROM "Sale" s WHERE s."cashierId"=u.id AND s.status<>'VOIDED' AND s."createdAt">=${f.start} AND s."createdAt"<${f.end}) AS net,
        (SELECT COUNT(*)::int FROM "Sale" s WHERE s."voidedById"=u.id AND s."voidedAt">=${f.start} AND s."voidedAt"<${f.end}) AS voids,
        (SELECT COUNT(*)::int FROM "Return" r WHERE r."processedById"=u.id AND r."createdAt">=${f.start} AND r."createdAt"<${f.end}) AS returns,
        (SELECT COALESCE(SUM("refundAmount"),0) FROM "Return" r WHERE r."processedById"=u.id AND r."createdAt">=${f.start} AND r."createdAt"<${f.end}) AS refunds,
        (SELECT COUNT(*)::int FROM "StockAdjustment" a WHERE a."requestedById"=u.id AND a."createdAt">=${f.start} AND a."createdAt"<${f.end}) AS adjustments
      FROM "User" u WHERE u.status='ACTIVE' ${opt(f.employeeId, S` AND u.id = ${f.employeeId}`)} ORDER BY net DESC`),
  },
  shift_history: {
    perm: "reports.employee", group: "employees",
    columns: [{ key: "date", label: "col.date", type: "date" }, { key: "employee", label: "col.employee", type: "text" }, { key: "template", label: "col.shift", type: "text" }, { key: "startAt", label: "col.start", type: "datetime" }, { key: "endAt", label: "col.end", type: "datetime" }, { key: "status", label: "col.status", type: "status" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT sa.date, e."fullName" AS employee, t.name AS template, sa."startAt", sa."endAt", sa.status::text AS status FROM "ShiftAssignment" sa JOIN "Employee" e ON e.id = sa."employeeId" LEFT JOIN "ShiftTemplate" t ON t.id = sa."templateId"
      WHERE sa.date >= ${f.ds}::date AND sa.date < ${f.de}::date ${opt(f.employeeId, S` AND sa."employeeId" = ${f.employeeId}`)} ORDER BY sa."startAt" DESC`),
  },
  // ─── Finance ───
  financial_summary: {
    perm: "reports.financial", group: "finance",
    columns: [{ key: "item", label: "col.item", type: "text" }, { key: "amount", label: "col.amount", type: "money" }],
    run: async (f) => {
      const s = await financialSummary(f.start, f.end, f.branchId);
      return Object.entries(s).map(([item, amount]) => ({ item: `fin.${item}`, amount }));
    },
  },
  cash_flow: {
    perm: "reports.financial", group: "finance",
    columns: [{ key: "day", label: "col.date", type: "date" }, { key: "type", label: "col.type", type: "status" }, { key: "inflow", label: "col.inflow", type: "money", total: true }, { key: "outflow", label: "col.outflow", type: "money", total: true }, { key: "net", label: "col.net", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT to_char(date_trunc('day', t."createdAt"), 'YYYY-MM-DD') AS day, t.type::text AS type, COALESCE(SUM(t.amount) FILTER (WHERE t.amount > 0),0) AS inflow, COALESCE(-SUM(t.amount) FILTER (WHERE t.amount < 0),0) AS outflow, SUM(t.amount) AS net
      FROM "CashTransaction" t WHERE t.method = 'CASH' AND t.type <> 'OPENING' AND t."createdAt" >= ${f.start} AND t."createdAt" < ${f.end} GROUP BY 1, 2 ORDER BY 1, 2`),
  },
  expenses: {
    perm: "reports.financial", group: "finance",
    columns: [{ key: "date", label: "col.date", type: "date" }, { key: "number", label: "col.number", type: "text" }, { key: "category", label: "col.category", type: "text" }, { key: "description", label: "col.description", type: "text" }, { key: "status", label: "col.status", type: "status" }, { key: "amount", label: "col.amount", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT e.date, e.number, c.name AS category, e.description, e.status::text AS status, e.amount FROM "Expense" e JOIN "ExpenseCategory" c ON c.id = e."categoryId"
      WHERE e.date >= ${f.ds}::date AND e.date < ${f.de}::date ${opt(f.status, S` AND e.status::text = ${f.status}`)} ${opt(f.categoryId, S` AND e."categoryId" = ${f.categoryId}`)} ORDER BY e.date DESC`),
  },
  cash_closings: {
    perm: "reports.financial", group: "finance",
    columns: [{ key: "number", label: "col.number", type: "text" }, { key: "register", label: "col.register", type: "text" }, { key: "user", label: "col.user", type: "text" }, { key: "closedAt", label: "col.closed_at", type: "datetime" }, { key: "expected", label: "col.expected", type: "money", total: true }, { key: "counted", label: "col.counted", type: "money", total: true }, { key: "difference", label: "col.difference", type: "money", total: true }, { key: "status", label: "col.status", type: "status" }],
    run: (f) => prisma.$queryRaw(S`
      SELECT cs.number, r.name AS register, u."displayName" AS "user", cs."closedAt", cs."expectedBalance" AS expected, cs."countedBalance" AS counted, cs.difference, cs.status::text AS status
      FROM "CashSession" cs JOIN "CashRegister" r ON r.id = cs."registerId" JOIN "User" u ON u.id = cs."openedById"
      WHERE cs."closedAt" >= ${f.start} AND cs."closedAt" < ${f.end} ORDER BY cs."closedAt" DESC`),
  },
  payment_methods: {
    perm: "reports.financial", group: "finance",
    columns: [{ key: "method", label: "col.method", type: "status" }, { key: "sales", label: "col.sales", type: "money", total: true }, { key: "refunds", label: "col.refunds", type: "money", total: true }, { key: "net", label: "col.net", type: "money", total: true }],
    run: (f) => prisma.$queryRaw(S`
      SELECT t.method::text AS method, COALESCE(SUM(t.amount) FILTER (WHERE t.type='SALE'),0) AS sales, COALESCE(-SUM(t.amount) FILTER (WHERE t.type='REFUND'),0) AS refunds, SUM(t.amount) AS net
      FROM "CashTransaction" t WHERE t.type IN ('SALE','REFUND') AND t."createdAt" >= ${f.start} AND t."createdAt" < ${f.end} GROUP BY t.method ORDER BY net DESC`),
  },
};

function withProfit(r: Record<string, unknown>) {
  const net = num(r.net);
  const cogs = num(r.cogs);
  return { ...r, net: net.toFixed(2), cogs: cogs.toFixed(2), profit: (net - cogs).toFixed(2), margin: net ? (((net - cogs) / net) * 100).toFixed(1) : "0" };
}

export const REPORTS = Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, { perm: d.perm, group: d.group, columns: d.columns }]));

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function resolveRange(f: Filters) {
  const end = f.to ? addDays(new Date(`${f.to}T00:00:00`), 1) : addDays(startOfToday(), 1);
  const start = f.from ? new Date(`${f.from}T00:00:00`) : addDays(startOfToday(), -29);
  return { start, end };
}

export async function runReport(key: string, f: Filters, perms: string[]) {
  const d = defs[key];
  if (!d) throw new AppError("not_found", 404);
  if (!perms.includes(d.perm)) throw new AppError("forbidden", 403, { perm: d.perm });
  const { start, end } = resolveRange(f);
  const raw = await d.run({ ...f, start, end, ds: ymd(start), de: ymd(end) });
  const rows = raw.map((r) => {
    const o: Record<string, unknown> = {};
    for (const c of d.columns) {
      const v = r[c.key];
      o[c.key] = v instanceof Prisma.Decimal ? v.toFixed(2) : typeof v === "bigint" ? Number(v) : v instanceof Date ? v.toISOString() : v ?? null;
    }
    return o;
  });
  const totals: Record<string, string | number> = {};
  for (const c of d.columns.filter((c) => c.total)) {
    const t = rows.reduce((a, r) => a + num(r[c.key]), 0);
    totals[c.key] = c.type === "money" ? t.toFixed(2) : t;
  }
  return { key, group: d.group, columns: d.columns, rows, totals, range: { from: start.toISOString(), to: addDays(end, -1).toISOString() } };
}

/** Consistent financial summary for a period (used by dashboard, finance page and report). */
export async function financialSummary(start: Date, end: Date, branchId?: string) {
  const b = branchId ? S` AND s."branchId" = ${branchId}` : Prisma.empty;
  const [sales] = await prisma.$queryRaw<{ gross: Prisma.Decimal; discounts: Prisma.Decimal; net: Prisma.Decimal; cogs: Prisma.Decimal; tax: Prisma.Decimal }[]>(S`
    SELECT COALESCE(SUM(s.subtotal),0) AS gross, COALESCE(SUM(s."discountTotal"),0) AS discounts, COALESCE(SUM(s.total),0) AS net, COALESCE(SUM(s."costTotal"),0) AS cogs, COALESCE(SUM(s."taxTotal"),0) AS tax
    FROM "Sale" s WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${start} AND s."createdAt" < ${end} ${b}`);
  const [rets] = await prisma.$queryRaw<{ refunds: Prisma.Decimal; cost_back: Prisma.Decimal }[]>(S`
    SELECT COALESCE(SUM(ri."refundAmount"),0) AS refunds, COALESCE(SUM(CASE WHEN ri.restocked THEN si."unitCost" * ri.quantity ELSE 0 END),0) AS cost_back
    FROM "ReturnItem" ri JOIN "Return" r ON r.id = ri."returnId" JOIN "SaleItem" si ON si.id = ri."saleItemId" WHERE r."createdAt" >= ${start} AND r."createdAt" < ${end}`);
  const [exp] = await prisma.$queryRaw<{ amt: Prisma.Decimal }[]>(S`SELECT COALESCE(SUM(amount),0) AS amt FROM "Expense" WHERE status IN ('APPROVED','PAID') AND date >= ${ymd(start)}::date AND date < ${ymd(end)}::date`);
  const [pay] = await prisma.$queryRaw<{ amt: Prisma.Decimal }[]>(S`SELECT COALESCE(SUM("netPay"),0) AS amt FROM "PayrollRecord" WHERE status = 'PAID' AND "paymentDate" >= ${start} AND "paymentDate" < ${end}`);
  const gross = num(sales.gross);
  const discounts = num(sales.discounts);
  const refunds = num(rets.refunds);
  const netSales = num(sales.net) - refunds;
  const cogs = num(sales.cogs) - num(rets.cost_back);
  const grossProfit = netSales - cogs;
  const expenses = num(exp.amt);
  const payroll = num(pay.amt);
  return {
    gross_sales: gross.toFixed(2),
    discounts: discounts.toFixed(2),
    refunds: refunds.toFixed(2),
    net_sales: netSales.toFixed(2),
    cogs: cogs.toFixed(2),
    gross_profit: grossProfit.toFixed(2),
    gross_margin: netSales ? ((grossProfit / netSales) * 100).toFixed(1) : "0.0",
    expenses: expenses.toFixed(2),
    payroll: payroll.toFixed(2),
    net_operating: (grossProfit - expenses - payroll).toFixed(2),
    tax_included: num(sales.tax).toFixed(2),
  };
}
