import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { D, ZERO } from "@/lib/money";
import { printContext, PrintPage, PrintHeader, Table } from "../../print-kit";

export default async function StatementPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const c = await printContext("suppliers.view");
  const { id } = await params;
  const sp = await searchParams;
  const s = await prisma.supplier.findUnique({ where: { id } });
  if (!s) notFound();
  const gte = sp.from ? new Date(`${sp.from}T00:00:00`) : undefined;
  const lt = sp.to ? new Date(new Date(`${sp.to}T00:00:00`).getTime() + 86400_000) : undefined;
  const opening = gte ? (await prisma.supplierTransaction.aggregate({ where: { supplierId: id, date: { lt: gte } }, _sum: { amount: true } }))._sum.amount ?? ZERO : ZERO;
  const txns = await prisma.supplierTransaction.findMany({ where: { supplierId: id, date: { ...(gte ? { gte } : {}), ...(lt ? { lt } : {}) } }, orderBy: { date: "asc" } });
  let bal = D(opening);
  const rows = txns.map((t) => { bal = bal.plus(t.amount); return [c.dateTime(t.date), c.t(`suppliertxn.${t.type}`), t.reference ?? "", D(t.amount).greaterThan(0) ? c.money(t.amount, false) : "", D(t.amount).lessThan(0) ? c.money(D(t.amount).negated(), false) : "", c.money(bal, false)]; });
  return (
    <PrintPage locale={c.locale} title={`${s.name} statement`}>
      <PrintHeader pharmacy={c.pharmacy} settings={c.settings} title={c.t("suppliers.statement")} subtitle={`${s.name} · ${sp.from ?? ""} – ${sp.to ?? ""}`} />
      <p className="mb-2">{c.t("suppliers.opening_balance")}: <b>{c.money(opening)}</b></p>
      <Table head={[c.t("col.date"), c.t("col.type"), c.t("col.reference"), c.t("col.debit"), c.t("col.credit"), c.t("col.balance")]} rows={rows} foot={["", "", c.t("suppliers.closing_balance"), "", "", c.money(bal)]} />
    </PrintPage>
  );
}
