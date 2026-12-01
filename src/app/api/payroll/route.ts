import { Prisma, PayrollStatus } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "payroll.view" }, async (ctx) => {
  const p = paging(ctx.query, ["periodStart", "netPay", "createdAt"], "periodStart");
  const where: Prisma.PayrollRecordWhereInput = {};
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as PayrollStatus;
  if (ctx.query.get("employeeId")) where.employeeId = ctx.query.get("employeeId")!;
  if (ctx.query.get("period")) where.periodStart = new Date(`${ctx.query.get("period")}-01T00:00:00.000Z`);
  const include = { employee: { select: { fullName: true, code: true, jobTitle: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("payroll.export");
    const all = await prisma.payrollRecord.findMany({ where, include, orderBy: { periodStart: "desc" } });
    const cols = [{ key: "number", label: "col.number" }, { key: "employee", label: "col.employee" }, { key: "periodStart", label: "col.period_start", type: "date" }, { key: "periodEnd", label: "col.period_end", type: "date" }, { key: "baseSalary", label: "col.base_salary", type: "money" }, { key: "bonuses", label: "col.bonuses", type: "money" }, { key: "allowances", label: "col.allowances", type: "money" }, { key: "deductions", label: "col.deductions", type: "money" }, { key: "advances", label: "col.advances", type: "money" }, { key: "netPay", label: "col.net_pay", type: "money" }, { key: "status", label: "col.status", type: "status" }];
    return exportResponse(cols, all.map((r) => ({ ...r, employee: r.employee.fullName, periodStart: r.periodStart.toISOString(), periodEnd: r.periodEnd.toISOString(), baseSalary: String(r.baseSalary), bonuses: String(r.bonuses), allowances: String(r.allowances), deductions: String(r.deductions), advances: String(r.advances), netPay: String(r.netPay) })), format, "payroll", ctx.user.locale as Locale);
  }
  const [rows, total, sum] = await Promise.all([
    prisma.payrollRecord.findMany({ where, include, orderBy: p.orderBy, skip: p.skip, take: p.take }),
    prisma.payrollRecord.count({ where }),
    prisma.payrollRecord.aggregate({ where: { ...where, status: { not: "CANCELLED" } }, _sum: { netPay: true } }),
  ]);
  return { ...paged(rows, total, p), sum: sum._sum.netPay ?? "0" };
});
