import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { getSettings } from "@/server/settings";

/** Small reference lists for forms & filters (scoped by permission). */
export const GET = api({}, async (ctx) => {
  const s = await getSettings();
  const [categories, manufacturers, suppliers, employees, registers, expenseCategories, branches, shiftTemplates, users] = await Promise.all([
    prisma.medicineCategory.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, nameAr: true } }),
    prisma.manufacturer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ctx.can(["suppliers.view", "purchases.view", "purchase_orders.view", "reports.view"]) ? prisma.supplier.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }) : [],
    ctx.can(["employees.view", "attendance.view", "shifts.view", "payroll.view", "reports.employee"]) ? prisma.employee.findMany({ where: { status: { not: "TERMINATED" } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true, code: true, jobTitle: true } }) : [],
    prisma.cashRegister.findMany({ where: { isActive: true, branchId: ctx.branchId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.expenseCategory.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, key: true, name: true, nameAr: true } }),
    prisma.branch.findMany({ where: { isActive: true }, select: { id: true, name: true, nameAr: true, code: true } }),
    prisma.shiftTemplate.findMany({ where: { isActive: true }, orderBy: { startTime: "asc" } }),
    ctx.can(["reports.employee", "audit.view", "users.view"]) ? prisma.user.findMany({ orderBy: { displayName: "asc" }, select: { id: true, displayName: true, username: true } }) : [],
  ]);
  return { categories, manufacturers, suppliers, employees, registers, expenseCategories, branches, shiftTemplates, users, paymentMethods: s.pos.paymentMethods, multiBranch: s.general.multiBranch, customersEnabled: s.general.customersEnabled, expiryWindows: s.inventory.expiryWarningDays };
});
