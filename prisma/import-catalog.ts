/**
 * One-time import of data/demo-catalog-1000.xlsx (generated DEMO catalog — not real medicines/prices/barcodes).
 * Idempotent: skipped when CAT-0001 already exists. Stock is booked as ONE confirmed goods receipt so batches,
 * inventory movements and the supplier ledger stay consistent (Σ movements = batch quantity).
 * Uses bulk inserts so it finishes quickly even over a high-latency connection.
 */
import ExcelJS from "exceljs";
import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient();
const FILE = "data/demo-catalog-1000.xlsx";
const CATS: Record<string, string> = {
  "الإسعافات الأولية": "First aid", "فيتامينات ومكملات": "Vitamins & supplements", "العناية بالفم والأسنان": "Oral care",
  "العناية الشخصية": "Personal care", "مستلزمات طبية": "Medical supplies", "رعاية الأطفال": "Baby care", "أدوية": "Medicines", "العناية بالبشرة": "Skin care",
};

async function main() {
  if (await prisma.medicine.findUnique({ where: { sku: "CAT-0001" } })) return console.log("  Catalog already imported — skipped.");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  const ws = wb.worksheets[0];
  const head = (ws.getRow(1).values as unknown[]).slice(1).map(String);
  const rows: Record<string, unknown>[] = [];
  ws.eachRow((r, i) => { if (i > 1) rows.push(Object.fromEntries(head.map((h, k) => [h, (r.values as unknown[])[k + 1]]))); });
  console.log(`  Importing ${rows.length} catalog rows …`);

  const owner = await prisma.user.findFirstOrThrow({ where: { role: { key: "owner" } } });
  const branch = await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const catId: Record<string, string> = {};
  for (const ar of new Set(rows.map((r) => String(r.category)))) {
    const name = CATS[ar] ?? ar;
    const c = await prisma.medicineCategory.upsert({ where: { name }, create: { name, nameAr: ar }, update: {} });
    catId[ar] = c.id;
  }
  const mfr = await prisma.manufacturer.upsert({ where: { name: "Demo Manufacturer" }, create: { name: "Demo Manufacturer" }, update: {} });
  const supName = String(rows[0].supplier);
  const supplier = (await prisma.supplier.findFirst({ where: { name: supName } })) ?? (await prisma.supplier.create({ data: { code: "SUP-CAT-1", name: supName, notes: "[DEMO] generated catalog supplier" } }));

  const num = (r: Record<string, unknown>) => String(r.medicine_id).replace(/\D/g, "").padStart(4, "0");
  const strength = (v: unknown) => (String(v ?? "").includes("غير محدد") ? null : (v as string | null));

  await prisma.$transaction(async (tx) => {
    const meds = await tx.medicine.createManyAndReturn({
      data: rows.map((r) => ({
        sku: `CAT-${num(r)}`, barcode: String(r.barcode), name: String(r.product_name), categoryId: catId[String(r.category)], manufacturerId: mfr.id,
        dosageForm: (r.dosage_form as string) ?? null, strength: strength(r.strength), packageDescription: `${r.package_size ?? ""} · [DEMO] generated catalog`.trim(),
        unit: "pack", purchasePrice: Number(r.purchase_price_egp), sellingPrice: Number(r.selling_price_egp), minStock: Number(r.min_stock) || 0, reorderLevel: Number(r.min_stock) || 0,
      })),
      select: { id: true, sku: true },
    });
    const medBySku = new Map(meds.map((m) => [m.sku, m.id]));
    const stocked = rows.filter((r) => Number(r.stock_quantity) > 0);
    const total = stocked.reduce((a, r) => a + Number(r.purchase_price_egp) * Number(r.stock_quantity), 0);
    const year = new Date().getFullYear();
    const [{ value }] = await tx.$queryRaw<{ value: number }[]>`INSERT INTO "Counter" ("key","value") VALUES (${`GRN-${year}`}, 1) ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1 RETURNING "value"`;
    const number = `GRN-${year}-${String(value).padStart(6, "0")}`;
    const now = new Date();
    const receipt = await tx.goodsReceipt.create({
      data: { number, branchId: branch.id, supplierId: supplier.id, supplierInvoiceNo: "DEMO-CATALOG-IMPORT", status: "CONFIRMED", totalCost: new Prisma.Decimal(total.toFixed(2)), receivedById: owner.id, confirmedById: owner.id, confirmedAt: now, notes: "[DEMO] opening stock from generated catalog import" },
    });
    const items = await tx.goodsReceiptItem.createManyAndReturn({
      data: stocked.map((r) => ({ receiptId: receipt.id, medicineId: medBySku.get(`CAT-${num(r)}`)!, batchNumber: String(r.batch_number), expiryDate: new Date(`${String(r.expiry_date).slice(0, 10)}T00:00:00.000Z`), quantity: Number(r.stock_quantity), unitCost: Number(r.purchase_price_egp) })),
      select: { id: true, medicineId: true, batchNumber: true, expiryDate: true, quantity: true, unitCost: true },
    });
    const batches = await tx.batch.createManyAndReturn({
      data: items.map((i) => ({ branchId: branch.id, medicineId: i.medicineId, batchNumber: i.batchNumber, supplierId: supplier.id, receiptItemId: i.id, purchaseDate: now, expiryDate: i.expiryDate, purchasePrice: i.unitCost, quantityReceived: i.quantity, quantityAvailable: i.quantity })),
      select: { id: true, medicineId: true, quantityAvailable: true, purchasePrice: true },
    });
    await tx.inventoryMovement.createMany({
      data: batches.map((b) => ({ branchId: branch.id, medicineId: b.medicineId, batchId: b.id, type: "PURCHASE_RECEIPT" as const, quantity: b.quantityAvailable, previousQty: 0, newQty: b.quantityAvailable, unitCost: b.purchasePrice, referenceType: "RECEIPT", referenceId: receipt.id, userId: owner.id, notes: number })),
    });
    await tx.supplierTransaction.create({ data: { supplierId: supplier.id, type: "INVOICE", amount: new Prisma.Decimal(total.toFixed(2)), reference: "DEMO-CATALOG-IMPORT", referenceType: "RECEIPT", referenceId: receipt.id, createdById: owner.id } });
    await tx.auditLog.create({ data: { userId: owner.id, action: "DATA_IMPORT", entityType: "Medicine", description: `[DEMO] catalog import: ${meds.length} medicines, ${batches.length} batches (${number})`, metadata: { file: FILE, medicines: meds.length, batches: batches.length } } });
    console.log(`  Imported ${meds.length} medicines and ${batches.length} batches via ${number}.`);
  }, { timeout: 120_000, maxWait: 20_000 });
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
