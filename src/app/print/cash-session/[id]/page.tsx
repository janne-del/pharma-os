import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/permissions";
import { sessionSummary } from "@/server/services/cash";
import { printContext, PrintPage, PrintHeader, Table } from "../../print-kit";

export default async function CashPrint({ params }: { params: Promise<{ id: string }> }) {
  const c = await printContext("cash.view");
  const sum = await sessionSummary((await params).id).catch(() => null);
  if (!sum || (sum.session.openedById !== c.user.id && !hasPerm(c.user.permissions, ["cash.manage", "cash.approve"]))) notFound();
  const s = sum.session;
  const ids = [s.openedById, s.closedById, s.reviewedById].filter(Boolean) as string[];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  const rows: [string, string][] = [
    [c.t("col.register"), s.register.name], [c.t("cash.opened_at"), `${c.dateTime(s.openedAt)} · ${users.get(s.openedById)}`], [c.t("col.closed_at"), s.closedAt ? `${c.dateTime(s.closedAt)} · ${users.get(s.closedById!)}` : "—"],
    [c.t("cash.opening_balance"), c.money(s.openingBalance)],
    ...Object.entries(sum.byType).filter(([k]) => k !== "OPENING").map(([k, v]) => [c.t(`cashtxn.${k}`), c.money(v)] as [string, string]),
    [c.t("cash.expected_cash"), c.money(s.expectedBalance ?? sum.expected)], [c.t("cash.counted"), c.money(s.countedBalance)], [c.t("cash.difference"), c.money(s.difference)],
    [c.t("col.status"), c.t(`status.${s.status}`)], [c.t("col.approved_by"), s.reviewedById ? users.get(s.reviewedById) ?? "" : "—"],
  ];
  return (
    <PrintPage locale={c.locale} title={s.number}>
      <PrintHeader pharmacy={c.pharmacy} settings={c.settings} title={c.t("cash.closing_report")} subtitle={s.number} />
      <Table head={[c.t("col.item"), c.t("col.amount")]} rows={rows} />
      {Object.keys(sum.byMethod).length > 0 && <><p className="mt-4 font-bold">{c.t("cash.non_cash_note")}</p><Table head={[c.t("col.method"), c.t("col.amount")]} rows={Object.entries(sum.byMethod).map(([m, v]) => [c.t(`status.${m}`), c.money(v)])} /></>}
      {s.notes && <p className="mt-3"><b>{c.t("col.notes")}:</b> {s.notes}</p>}
      <div className="mt-16 grid grid-cols-2 gap-8 text-center"><p className="border-t border-black pt-1">{c.t("print.cashier_signature")}</p><p className="border-t border-black pt-1">{c.t("print.approved_by")}</p></div>
    </PrintPage>
  );
}
