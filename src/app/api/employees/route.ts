import { Prisma, EmploymentStatus } from "@prisma/client";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { employeeSchema } from "@/server/schemas";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/counter";
import { exportResponse } from "@/server/export";
import type { Locale } from "@/i18n";
import { redactEmployee } from "@/server/redact";

export const GET = api({ perm: "employees.view" }, async (ctx) => {
  const p = paging(ctx.query, ["fullName", "hireDate", "code", "createdAt"], "fullName");
  if (!ctx.query.get("dir")) p.orderBy = { fullName: "asc" } as never;
  const where: Prisma.EmployeeWhereInput = {};
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as EmploymentStatus;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ fullName: { contains: q, mode: "insensitive" } }, { code: { equals: q, mode: "insensitive" } }, { phone: { contains: q } }, { jobTitle: { contains: q, mode: "insensitive" } }];
  const include = { defaultShift: { select: { name: true, nameAr: true, startTime: true, endTime: true } }, user: { select: { username: true, role: { select: { name: true, nameAr: true } } } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("employees.export");
    const all = (await prisma.employee.findMany({ where, include, orderBy: { fullName: "asc" } })).map((e) => redactEmployee(e, ctx.can));
    const cols = [{ key: "code", label: "col.code" }, { key: "fullName", label: "col.name" }, { key: "jobTitle", label: "col.job_title" }, { key: "phone", label: "col.phone" }, { key: "status", label: "col.status", type: "status" }, { key: "hireDate", label: "col.hire_date", type: "date" }, ...(ctx.can("employees.salary_view") ? [{ key: "baseSalary", label: "col.base_salary", type: "money" }] : [])];
    return exportResponse(cols, all.map((e) => ({ ...e, hireDate: e.hireDate.toISOString(), baseSalary: e.baseSalary ? String(e.baseSalary) : "" })), format, "employees", ctx.user.locale as Locale);
  }
  const [rows, total] = await Promise.all([prisma.employee.findMany({ where, include, orderBy: p.orderBy, skip: p.skip, take: p.take }), prisma.employee.count({ where })]);
  return paged(rows.map((e) => redactEmployee(e, ctx.can)), total, p);
});

export const POST = api({ perm: "employees.create", schema: employeeSchema }, async (ctx) => {
  const { baseSalary, salaryPeriod, notes, ...rest } = ctx.body;
  const data: Prisma.EmployeeUncheckedCreateInput = { ...rest, code: "", hireDate: new Date(`${rest.hireDate}T00:00:00.000Z`) };
  if (ctx.can("payroll.edit") || ctx.can("employees.salary_view")) {
    if (baseSalary !== undefined) data.baseSalary = baseSalary;
    if (salaryPeriod) data.salaryPeriod = salaryPeriod;
  }
  if (ctx.can("employees.notes")) data.notes = notes;
  const e = await prisma.$transaction(async (tx) => {
    data.code = (await nextNumber(tx, "EMP", "")).replace("EMP--", "EMP-");
    return tx.employee.create({ data });
  });
  await audit({ userId: ctx.user.id, action: "EMPLOYEE_CREATE", entityType: "Employee", entityId: e.id, description: e.fullName, after: { ...rest, baseSalary: data.baseSalary !== undefined ? "[set]" : undefined } });
  return e;
});
