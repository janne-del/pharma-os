import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { dateOnly } from "@/server/services/hr";

export const GET = api({}, async (ctx) => {
  if (!ctx.user.employeeId) return { employee: null };
  const d = new Date();
  const today = dateOnly(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  const [rec, next] = await Promise.all([
    prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: ctx.user.employeeId, date: today } } }),
    prisma.shiftAssignment.findFirst({ where: { employeeId: ctx.user.employeeId, endAt: { gte: new Date() }, status: "SCHEDULED" }, orderBy: { startAt: "asc" }, include: { template: true } }),
  ]);
  return { employee: ctx.user.employeeId, today: rec, nextShift: next };
});
