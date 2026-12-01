import { prisma } from "@/lib/db";
import { printContext, PrintPage } from "../print-kit";
import { BarcodeLabels } from "./labels";

export default async function BarcodePrint({ searchParams }: { searchParams: Promise<{ ids?: string; categoryId?: string; copies?: string }> }) {
  const c = await printContext(["medicines.print", "medicines.view"]);
  const sp = await searchParams;
  const meds = await prisma.medicine.findMany({
    where: { status: "ACTIVE", ...(sp.ids ? { id: { in: sp.ids.split(",") } } : sp.categoryId ? { categoryId: sp.categoryId } : {}) },
    orderBy: { name: "asc" }, take: 500, select: { id: true, name: true, nameAr: true, sku: true, barcode: true, sellingPrice: true, strength: true },
  });
  const copies = Math.min(50, Math.max(1, Number(sp.copies ?? (sp.ids ? 6 : 1))));
  return (
    <PrintPage locale={c.locale} title="Barcodes">
      <BarcodeLabels items={meds.map((m) => ({ code: m.barcode ?? m.sku, label: (c.locale === "ar" ? m.nameAr || m.name : m.name) + (m.strength ? ` ${m.strength}` : ""), price: c.money(m.sellingPrice) }))} copies={copies} />
    </PrintPage>
  );
}
