import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { printContext, PrintPage, PrintHeader, Table } from "../../print-kit";

export default async function POPrint({ params }: { params: Promise<{ id: string }> }) {
  const c = await printContext(["purchase_orders.print", "purchase_orders.view"]);
  const po = await prisma.purchaseOrder.findUnique({ where: { id: (await params).id }, include: { supplier: true, items: { include: { medicine: true } } } });
  if (!po) notFound();
  return (
    <PrintPage locale={c.locale} title={po.number}>
      <PrintHeader pharmacy={c.pharmacy} settings={c.settings} title={c.t("print.purchase_order")} subtitle={po.number} />
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div><b>{c.t("col.supplier")}:</b> {po.supplier.name}<br />{po.supplier.phone}<br />{po.supplier.address}</div>
        <div><b>{c.t("col.date")}:</b> {c.date(po.createdAt)}<br /><b>{c.t("col.expected_date")}:</b> {c.date(po.expectedDate, true)}<br /><b>{c.t("col.status")}:</b> {c.t(`status.${po.status}`)}</div>
      </div>
      <Table head={["#", c.t("col.medicine"), c.t("col.sku"), c.t("col.quantity"), c.t("po.est_cost"), c.t("col.total")]}
        rows={po.items.map((i, k) => [k + 1, i.medicine.name, i.medicine.sku, c.num(i.quantity), c.money(i.estimatedUnitCost, false), c.money(Number(i.estimatedUnitCost) * i.quantity, false)])}
        foot={["", c.t("col.total"), "", "", "", c.money(po.total)]} />
      {po.notes && <p className="mt-3"><b>{c.t("col.notes")}:</b> {po.notes}</p>}
      <div className="mt-12 grid grid-cols-2 gap-8 text-center"><p className="border-t border-black pt-1">{c.t("print.prepared_by")}</p><p className="border-t border-black pt-1">{c.t("print.approved_by")}</p></div>
    </PrintPage>
  );
}
