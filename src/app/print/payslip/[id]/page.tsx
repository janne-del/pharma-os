import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { printContext, PrintPage, PrintHeader } from "../../print-kit";

export default async function PayslipPrint({ params }: { params: Promise<{ id: string }> }) {
  const c = await printContext(["payroll.print", "payroll.view"]);
  const p = await prisma.payrollRecord.findUnique({ where: { id: (await params).id }, include: { employee: true, adjustments: true } });
  if (!p) notFound();
  const row = (k: string, v: string, bold = false) => <tr className={bold ? "border-t-2 border-black font-bold" : "border-b border-gray-300"}><td className="py-1">{k}</td><td className="py-1 text-end">{v}</td></tr>;
  return (
    <PrintPage locale={c.locale} title={p.number}>
      <PrintHeader pharmacy={c.pharmacy} settings={c.settings} title={c.t("print.payslip")} subtitle={p.number} />
      <div className="mb-4 grid grid-cols-2 gap-2">
        <div><b>{c.t("col.employee")}:</b> {p.employee.fullName}<br /><b>{c.t("col.code")}:</b> {p.employee.code}<br /><b>{c.t("col.job_title")}:</b> {p.employee.jobTitle}</div>
        <div><b>{c.t("payroll.period")}:</b> {c.date(p.periodStart, true)} – {c.date(p.periodEnd, true)}<br /><b>{c.t("col.status")}:</b> {c.t(`status.${p.status}`)}<br /><b>{c.t("payroll.paid_on")}:</b> {p.paymentDate ? c.date(p.paymentDate) : "—"}</div>
      </div>
      <table className="w-full"><tbody>
        {row(c.t("col.base_salary"), c.money(p.baseSalary))}
        {p.adjustments.map((a) => row(`${c.t(`payadj.${a.type}`)} — ${a.reason}`, `${["BONUS", "ALLOWANCE"].includes(a.type) ? "+" : "-"} ${c.money(a.amount)}`))}
        {row(c.t("col.net_pay"), c.money(p.netPay), true)}
      </tbody></table>
      <div className="mt-16 grid grid-cols-2 gap-8 text-center"><p className="border-t border-black pt-1">{c.t("print.employee_signature")}</p><p className="border-t border-black pt-1">{c.t("print.approved_by")}</p></div>
    </PrintPage>
  );
}
