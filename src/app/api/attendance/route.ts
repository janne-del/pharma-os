import { Prisma, AttendanceStatus } from "@prisma/client";
import { z } from "zod";
import { api, paging, paged } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { dateOnly } from "@/server/services/hr";
import { AppError } from "@/server/errors";

export const GET = api({ perm: ["attendance.view"] }, async (ctx) => {
  const p = paging(ctx.query, ["date"], "date");
  const where: Prisma.AttendanceRecordWhereInput = {};
  const from = ctx.query.get("from");
  const to = ctx.query.get("to");
  if (from || to) where.date = { ...(from ? { gte: dateOnly(from) } : {}), ...(to ? { lte: dateOnly(to) } : {}) };
  if (ctx.query.get("employeeId")) where.employeeId = ctx.query.get("employeeId")!;
  if (ctx.query.get("status")) where.status = ctx.query.get("status") as AttendanceStatus;
  const [rows, total] = await Promise.all([
    prisma.attendanceRecord.findMany({ where, orderBy: [{ date: "desc" }, { checkIn: "desc" }], skip: p.skip, take: p.take, include: { employee: { select: { fullName: true, code: true } }, shiftAssignment: { select: { startAt: true, endAt: true } }, corrections: { where: { status: "PENDING" }, select: { id: true } } } }),
    prisma.attendanceRecord.count({ where }),
  ]);
  return paged(rows, total, p);
});

/** Manual record (absence / leave) by an authorised manager. */
export const POST = api({ perm: "attendance.create", schema: z.object({ employeeId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), status: z.enum(["ABSENT", "ON_LEAVE", "HALF_DAY"]), notes: z.string().max(300).nullish() }) }, async (ctx) => {
  const existing = await prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: ctx.body.employeeId, date: dateOnly(ctx.body.date) } } });
  if (existing) throw new AppError("attendance_exists", 409);
  const rec = await prisma.attendanceRecord.create({ data: { employeeId: ctx.body.employeeId, date: dateOnly(ctx.body.date), status: ctx.body.status, notes: ctx.body.notes ?? null, recordedById: ctx.user.id } });
  await audit({ userId: ctx.user.id, action: "ATTENDANCE_MARK", entityType: "AttendanceRecord", entityId: rec.id, after: ctx.body });
  return rec;
});
