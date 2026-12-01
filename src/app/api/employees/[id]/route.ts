import { Prisma } from "@prisma/client";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { employeeSchema } from "@/server/schemas";
import { audit, diff } from "@/server/audit";
import { AppError } from "@/server/errors";
import { redactEmployee } from "@/server/redact";

export const GET = api({ perm: "employees.view" }, async (ctx) => {
  const e = await prisma.employee.findUnique({
    where: { id: ctx.params.id },
    include: {
      defaultShift: true, branch: { select: { name: true } },
      user: { select: { id: true, username: true, status: true, lastLoginAt: true, role: { select: { name: true, nameAr: true } } } },
      attendance: { orderBy: { date: "desc" }, take: 60 },
      shifts: { orderBy: { startAt: "desc" }, take: 60, include: { template: { select: { name: true, nameAr: true } } } },
    },
  });
  if (!e) throw new AppError("not_found", 404);
  const payrolls = ctx.can("payroll.view") ? await prisma.payrollRecord.findMany({ where: { employeeId: e.id }, orderBy: { periodStart: "desc" }, take: 24 }) : null;
  let performance = null;
  if (e.user && ctx.can(["reports.employee", "reports.view"])) {
    const since = new Date(Date.now() - 30 * 86400_000);
    const [sales, returns, adjustments] = await Promise.all([
      prisma.sale.aggregate({ where: { cashierId: e.user.id, status: { not: "VOIDED" }, createdAt: { gte: since } }, _sum: { total: true }, _count: true }),
      prisma.return.count({ where: { processedById: e.user.id, createdAt: { gte: since } } }),
      prisma.stockAdjustment.count({ where: { requestedById: e.user.id, createdAt: { gte: since } } }),
    ]);
    const att = await prisma.attendanceRecord.aggregate({ where: { employeeId: e.id, date: { gte: since } }, _sum: { workedMinutes: true, lateMinutes: true }, _count: true });
    performance = { salesTotal: sales._sum.total ?? "0", salesCount: sales._count, returns, adjustments, workedHours: ((att._sum.workedMinutes ?? 0) / 60).toFixed(1), lateMinutes: att._sum.lateMinutes ?? 0, attendanceDays: att._count };
  }
  return { ...redactEmployee(e, ctx.can), payrolls, performance };
});

export const PATCH = api({ perm: "employees.edit", schema: employeeSchema }, async (ctx) => {
  const before = await prisma.employee.findUnique({ where: { id: ctx.params.id } });
  if (!before) throw new AppError("not_found", 404);
  const { baseSalary, salaryPeriod, notes, ...rest } = ctx.body;
  const data: Prisma.EmployeeUncheckedUpdateInput = { ...rest, hireDate: new Date(`${rest.hireDate}T00:00:00.000Z`) };
  const salaryChanged = (baseSalary !== undefined && Number(before.baseSalary) !== baseSalary) || (salaryPeriod && salaryPeriod !== before.salaryPeriod);
  if (salaryChanged) {
    ctx.require("payroll.edit"); // salary changes are a payroll modification
    data.baseSalary = baseSalary;
    if (salaryPeriod) data.salaryPeriod = salaryPeriod;
  }
  if (ctx.can("employees.notes") && notes !== undefined) data.notes = notes;
  const e = await prisma.employee.update({ where: { id: before.id }, data });
  const d = diff(before as never, { ...rest, hireDate: data.hireDate, ...(salaryChanged ? { baseSalary, salaryPeriod } : {}) } as never);
  await audit({ userId: ctx.user.id, action: salaryChanged ? "EMPLOYEE_SALARY_CHANGE" : "EMPLOYEE_UPDATE", entityType: "Employee", entityId: e.id, description: e.fullName, before: d.before, after: d.after });
  if (rest.status === "TERMINATED" && before.status !== "TERMINATED") {
    await prisma.user.updateMany({ where: { employeeId: e.id }, data: { status: "INACTIVE" } });
    await prisma.session.deleteMany({ where: { user: { employeeId: e.id } } });
  }
  return redactEmployee(e, ctx.can);
});
