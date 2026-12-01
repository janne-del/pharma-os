import { z } from "zod";
import { Prisma, AttendanceStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { D, ZERO, round2 } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { assertNotSelfApproval } from "./approval";
import { notifyPermission } from "./notifications";

// ───────────── Shifts ─────────────

export function dateOnly(s: string) {
  return new Date(`${s}T00:00:00.000Z`);
}
/** Combine a calendar date (YYYY-MM-DD) and local "HH:mm" into a Date in server local time. */
export function at(date: string, hhmm: string, addDay = 0) {
  const d = new Date(`${date}T${hhmm}:00`);
  d.setDate(d.getDate() + addDay);
  return d;
}

export const assignInput = z.object({
  employeeIds: z.array(z.string().min(1)).min(1).max(100),
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(62),
  templateId: z.string().nullish(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).nullish(),
  notes: z.string().max(300).nullish(),
});

export async function assignShifts(input: z.infer<typeof assignInput>, user: AuthUser) {
  let start = input.startTime ?? null;
  let end = input.endTime ?? null;
  if (input.templateId) {
    const t = await prisma.shiftTemplate.findUnique({ where: { id: input.templateId } });
    if (!t) throw new AppError("not_found", 404);
    start = t.startTime;
    end = t.endTime;
  }
  if (!start || !end) throw new AppError("shift_times_required", 422);
  const conflicts: { employeeId: string; date: string }[] = [];
  const toCreate: Prisma.ShiftAssignmentCreateManyInput[] = [];
  for (const employeeId of input.employeeIds) {
    for (const date of input.dates) {
      const startAt = at(date, start);
      const endAt = at(date, end, end <= start ? 1 : 0); // overnight
      const overlap = await prisma.shiftAssignment.findFirst({ where: { employeeId, status: { not: "CANCELLED" }, startAt: { lt: endAt }, endAt: { gt: startAt } } });
      if (overlap) conflicts.push({ employeeId, date });
      else toCreate.push({ employeeId, date: dateOnly(date), startAt, endAt, templateId: input.templateId ?? null, notes: input.notes ?? null, createdById: user.id });
    }
  }
  if (conflicts.length) throw new AppError("shift_conflict", 409, { conflicts });
  await prisma.shiftAssignment.createMany({ data: toCreate });
  await audit({ userId: user.id, action: "SHIFT_ASSIGN", entityType: "ShiftAssignment", description: `${toCreate.length} assignments`, after: { employees: input.employeeIds.length, dates: input.dates } });
  return { created: toCreate.length };
}

/** Coverage per template per day vs template.minStaff. */
export async function coverage(from: string, to: string) {
  const templates = await prisma.shiftTemplate.findMany({ where: { isActive: true } });
  const rows = await prisma.shiftAssignment.groupBy({
    by: ["templateId", "date"],
    where: { status: { not: "CANCELLED" }, date: { gte: dateOnly(from), lte: dateOnly(to) } },
    _count: true,
  });
  const map = new Map(rows.map((r) => [`${r.templateId}|${r.date.toISOString().slice(0, 10)}`, r._count]));
  const out: { date: string; templateId: string; template: string; templateAr: string | null; staffed: number; required: number; understaffed: boolean }[] = [];
  for (let d = dateOnly(from); d <= dateOnly(to); d = new Date(d.getTime() + 86400_000)) {
    const ds = d.toISOString().slice(0, 10);
    for (const t of templates) {
      const staffed = map.get(`${t.id}|${ds}`) ?? 0;
      out.push({ date: ds, templateId: t.id, template: t.name, templateAr: t.nameAr, staffed, required: t.minStaff, understaffed: staffed < t.minStaff });
    }
  }
  return out;
}

export async function decideSwap(id: string, approve: boolean, user: AuthUser) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.shiftSwapRequest.findUnique({ where: { id }, include: { assignment: true } });
    if (!r || r.status !== "PENDING") throw new AppError("swap_not_pending", 409);
    assertNotSelfApproval(user, r.requestedById);
    if (approve) {
      const a = r.assignment;
      const overlap = await tx.shiftAssignment.findFirst({ where: { employeeId: r.toEmployeeId, status: { not: "CANCELLED" }, startAt: { lt: a.endAt }, endAt: { gt: a.startAt } } });
      if (overlap) throw new AppError("shift_conflict", 409);
      await tx.shiftAssignment.update({ where: { id: a.id }, data: { employeeId: r.toEmployeeId } });
    }
    await tx.shiftSwapRequest.update({ where: { id }, data: { status: approve ? "APPROVED" : "REJECTED", approvedById: user.id, decidedAt: new Date() } });
    await audit({ userId: user.id, action: approve ? "SHIFT_SWAP_APPROVE" : "SHIFT_SWAP_REJECT", entityType: "ShiftSwapRequest", entityId: id, before: { employeeId: r.assignment.employeeId }, after: { employeeId: approve ? r.toEmployeeId : r.assignment.employeeId } }, tx);
    return { id, status: approve ? "APPROVED" : "REJECTED" };
  });
}

// ───────────── Attendance ─────────────

function minutesBetween(a: Date, b: Date) {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));
}

/** Pure computation, unit-tested. */
export function computeAttendance(opts: { checkIn: Date | null; checkOut: Date | null; breakMinutes: number; shiftStart?: Date | null; shiftEnd?: Date | null; graceMinutes: number }) {
  const { checkIn, checkOut, breakMinutes, shiftStart, shiftEnd, graceMinutes } = opts;
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let workedMinutes = 0;
  let status: AttendanceStatus = "PRESENT";
  if (checkIn && shiftStart) {
    const late = minutesBetween(shiftStart, checkIn);
    if (late > graceMinutes) {
      lateMinutes = late;
      status = "LATE";
    }
  }
  if (checkIn && checkOut) {
    workedMinutes = Math.max(0, minutesBetween(checkIn, checkOut) - breakMinutes);
    if (shiftEnd && checkOut < shiftEnd) earlyLeaveMinutes = minutesBetween(checkOut, shiftEnd);
  }
  if (!checkIn) status = "ABSENT";
  return { lateMinutes, earlyLeaveMinutes, workedMinutes, status };
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function clock(employeeId: string, kind: "in" | "out", user: AuthUser, notes?: string | null) {
  const settings = await getSettings();
  const ds = todayStr();
  const date = dateOnly(ds);
  const now = new Date();
  const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!emp || emp.status !== "ACTIVE") throw new AppError("employee_inactive", 409);
  const shift = await prisma.shiftAssignment.findFirst({
    where: { employeeId, status: { not: "CANCELLED" }, startAt: { lte: new Date(now.getTime() + 4 * 3600_000) }, endAt: { gte: new Date(now.getTime() - 4 * 3600_000) } },
    include: { template: true },
    orderBy: { startAt: "asc" },
  });
  const existing = await prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId, date } } });
  if (kind === "in") {
    if (existing?.checkIn) throw new AppError("already_checked_in", 409);
    const c = computeAttendance({ checkIn: now, checkOut: null, breakMinutes: 0, shiftStart: shift?.startAt, shiftEnd: shift?.endAt, graceMinutes: settings.employees.graceMinutes });
    const rec = await prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId, date } },
      create: { employeeId, date, checkIn: now, shiftAssignmentId: shift?.id, status: c.status, lateMinutes: c.lateMinutes, recordedById: user.id, notes: notes ?? null },
      update: { checkIn: now, shiftAssignmentId: shift?.id, status: c.status, lateMinutes: c.lateMinutes, recordedById: user.id },
    });
    await audit({ userId: user.id, action: "ATTENDANCE_CHECK_IN", entityType: "AttendanceRecord", entityId: rec.id, description: emp.fullName, after: { checkIn: now, late: c.lateMinutes } });
    if (c.lateMinutes > 0) {
      await notifyPermission(prisma, "attendance.manage", { category: "ATTENDANCE", titleKey: "notif.late_arrival", params: { employee: emp.fullName, minutes: c.lateMinutes }, link: "/attendance", dedupeKey: `LATE:${rec.id}` });
    }
    return rec;
  }
  if (!existing?.checkIn) throw new AppError("not_checked_in", 409);
  if (existing.checkOut) throw new AppError("already_checked_out", 409);
  const sh = existing.shiftAssignmentId ? await prisma.shiftAssignment.findUnique({ where: { id: existing.shiftAssignmentId }, include: { template: true } }) : null;
  const breakMinutes = sh?.template?.breakMinutes ?? 0;
  const c = computeAttendance({ checkIn: existing.checkIn, checkOut: now, breakMinutes, shiftStart: sh?.startAt, shiftEnd: sh?.endAt, graceMinutes: settings.employees.graceMinutes });
  const rec = await prisma.attendanceRecord.update({ where: { id: existing.id }, data: { checkOut: now, breakMinutes, workedMinutes: c.workedMinutes, earlyLeaveMinutes: c.earlyLeaveMinutes } });
  await audit({ userId: user.id, action: "ATTENDANCE_CHECK_OUT", entityType: "AttendanceRecord", entityId: rec.id, description: emp.fullName, after: { checkOut: now, worked: c.workedMinutes } });
  return rec;
}

export const correctionInput = z.object({
  checkIn: z.string().datetime({ offset: true }).nullish(),
  checkOut: z.string().datetime({ offset: true }).nullish(),
  breakMinutes: z.number().int().min(0).max(600).optional(),
  status: z.nativeEnum(AttendanceStatus).optional(),
  reason: z.string().min(3).max(500),
});

export async function requestCorrection(attendanceId: string, input: z.infer<typeof correctionInput>, user: AuthUser) {
  const rec = await prisma.attendanceRecord.findUnique({ where: { id: attendanceId } });
  if (!rec) throw new AppError("not_found", 404);
  const { reason, ...newValues } = input;
  const corr = await prisma.attendanceCorrection.create({
    data: { attendanceId, requestedById: user.id, reason, oldValues: { checkIn: rec.checkIn, checkOut: rec.checkOut, breakMinutes: rec.breakMinutes, status: rec.status } as Prisma.InputJsonValue, newValues: newValues as Prisma.InputJsonValue },
  });
  await notifyPermission(prisma, "attendance.approve", { category: "APPROVAL", titleKey: "notif.attendance_correction", params: {}, link: "/attendance?tab=corrections", dedupeKey: `ATTCORR:${corr.id}` });
  await audit({ userId: user.id, action: "ATTENDANCE_CORRECTION_REQUEST", entityType: "AttendanceRecord", entityId: attendanceId, before: corr.oldValues, after: newValues, description: reason });
  return corr;
}

export async function decideCorrection(id: string, approve: boolean, user: AuthUser) {
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const c = await tx.attendanceCorrection.findUnique({ where: { id }, include: { attendance: { include: { shiftAssignment: true } } } });
    if (!c || c.status !== "PENDING") throw new AppError("correction_not_pending", 409);
    assertNotSelfApproval(user, c.requestedById);
    if (approve) {
      const nv = c.newValues as { checkIn?: string | null; checkOut?: string | null; breakMinutes?: number; status?: AttendanceStatus };
      const a = c.attendance;
      const checkIn = nv.checkIn !== undefined ? (nv.checkIn ? new Date(nv.checkIn) : null) : a.checkIn;
      const checkOut = nv.checkOut !== undefined ? (nv.checkOut ? new Date(nv.checkOut) : null) : a.checkOut;
      const breakMinutes = nv.breakMinutes ?? a.breakMinutes;
      const comp = computeAttendance({ checkIn, checkOut, breakMinutes, shiftStart: a.shiftAssignment?.startAt, shiftEnd: a.shiftAssignment?.endAt, graceMinutes: settings.employees.graceMinutes });
      await tx.attendanceRecord.update({ where: { id: a.id }, data: { checkIn, checkOut, breakMinutes, workedMinutes: comp.workedMinutes, lateMinutes: comp.lateMinutes, earlyLeaveMinutes: comp.earlyLeaveMinutes, status: nv.status ?? comp.status, approvedById: user.id } });
    }
    await tx.attendanceCorrection.update({ where: { id }, data: { status: approve ? "APPROVED" : "REJECTED", approvedById: user.id, decidedAt: new Date() } });
    await audit({ userId: user.id, action: approve ? "ATTENDANCE_CORRECTION_APPROVE" : "ATTENDANCE_CORRECTION_REJECT", entityType: "AttendanceRecord", entityId: c.attendanceId, before: c.oldValues, after: c.newValues, approvedById: user.id }, tx);
    return { id, status: approve ? "APPROVED" : "REJECTED" };
  });
}

// ───────────── Payroll ─────────────

/** Net Pay = Base + Bonuses + Allowances − Approved Deductions − Advances. */
export function computeNet(p: { baseSalary: Prisma.Decimal.Value; bonuses: Prisma.Decimal.Value; allowances: Prisma.Decimal.Value; deductions: Prisma.Decimal.Value; advances: Prisma.Decimal.Value }) {
  return round2(D(p.baseSalary).plus(D(p.bonuses)).plus(D(p.allowances)).minus(D(p.deductions)).minus(D(p.advances)));
}

export const payrollGenerateInput = z.object({
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  employeeIds: z.array(z.string()).optional(),
});

export async function generatePayroll(input: z.infer<typeof payrollGenerateInput>, user: AuthUser) {
  if (input.periodEnd < input.periodStart) throw new AppError("invalid_period", 422);
  const settings = await getSettings();
  const emps = await prisma.employee.findMany({ where: { status: { in: ["ACTIVE", "ON_LEAVE"] }, ...(input.employeeIds?.length ? { id: { in: input.employeeIds } } : {}) } });
  const start = dateOnly(input.periodStart);
  const end = dateOnly(input.periodEnd);
  let created = 0;
  for (const e of emps) {
    const exists = await prisma.payrollRecord.findUnique({ where: { employeeId_periodStart_periodEnd: { employeeId: e.id, periodStart: start, periodEnd: end } } });
    if (exists) continue;
    const base = D(e.baseSalary);
    await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, "PAY");
      const rec = await tx.payrollRecord.create({ data: { number, employeeId: e.id, periodStart: start, periodEnd: end, baseSalary: base, netPay: base, createdById: user.id } });
      // Late deductions ONLY when an explicit policy is enabled; they still require payroll approval.
      if (settings.employees.lateDeductionEnabled && settings.employees.lateDeductionPerMinute > 0) {
        const late = await tx.attendanceRecord.aggregate({ where: { employeeId: e.id, date: { gte: start, lte: end } }, _sum: { lateMinutes: true } });
        const minutes = late._sum.lateMinutes ?? 0;
        if (minutes > 0) {
          const amt = round2(D(settings.employees.lateDeductionPerMinute).times(minutes));
          await tx.payrollAdjustment.create({ data: { payrollId: rec.id, type: "DEDUCTION", amount: amt, reason: `late:${minutes}`, createdById: user.id } });
          await tx.payrollRecord.update({ where: { id: rec.id }, data: { deductions: amt, netPay: computeNet({ baseSalary: base, bonuses: 0, allowances: 0, deductions: amt, advances: 0 }) } });
        }
      }
      await audit({ userId: user.id, action: "PAYROLL_CREATE", entityType: "PayrollRecord", entityId: rec.id, description: `${number} ${e.fullName}`, after: { base: base.toFixed(2) } }, tx);
    });
    created++;
  }
  return { created };
}

async function recalc(tx: Prisma.TransactionClient, payrollId: string) {
  const adj = await tx.payrollAdjustment.groupBy({ by: ["type"], where: { payrollId }, _sum: { amount: true } });
  const get = (t: string) => D(adj.find((a) => a.type === t)?._sum.amount ?? ZERO);
  const rec = await tx.payrollRecord.findUniqueOrThrow({ where: { id: payrollId } });
  const vals = { bonuses: get("BONUS"), allowances: get("ALLOWANCE"), deductions: get("DEDUCTION"), advances: get("ADVANCE") };
  return tx.payrollRecord.update({ where: { id: payrollId }, data: { ...vals, netPay: computeNet({ baseSalary: rec.baseSalary, ...vals }) } });
}

export const payrollAdjInput = z.object({ type: z.enum(["BONUS", "ALLOWANCE", "DEDUCTION", "ADVANCE"]), amount: z.number().positive().max(1e9), reason: z.string().min(2).max(300) });

export async function addPayrollAdjustment(payrollId: string, input: z.infer<typeof payrollAdjInput>, user: AuthUser) {
  return prisma.$transaction(async (tx) => {
    const rec = await tx.payrollRecord.findUnique({ where: { id: payrollId } });
    if (!rec) throw new AppError("not_found", 404);
    if (rec.status !== "DRAFT") throw new AppError("payroll_not_editable", 409);
    await tx.payrollAdjustment.create({ data: { payrollId, ...input, createdById: user.id } });
    const upd = await recalc(tx, payrollId);
    await audit({ userId: user.id, action: "PAYROLL_ADJUST", entityType: "PayrollRecord", entityId: payrollId, description: rec.number, before: { netPay: rec.netPay }, after: { ...input, netPay: upd.netPay } }, tx);
    return upd;
  });
}

export async function removePayrollAdjustment(payrollId: string, adjId: string, user: AuthUser) {
  return prisma.$transaction(async (tx) => {
    const rec = await tx.payrollRecord.findUnique({ where: { id: payrollId } });
    if (!rec || rec.status !== "DRAFT") throw new AppError("payroll_not_editable", 409);
    const a = await tx.payrollAdjustment.findFirst({ where: { id: adjId, payrollId } });
    if (!a) throw new AppError("not_found", 404);
    await tx.payrollAdjustment.delete({ where: { id: adjId } });
    const upd = await recalc(tx, payrollId);
    await audit({ userId: user.id, action: "PAYROLL_ADJUST_REMOVE", entityType: "PayrollRecord", entityId: payrollId, before: { type: a.type, amount: a.amount }, after: { netPay: upd.netPay } }, tx);
    return upd;
  });
}

export async function payrollAction(id: string, action: "submit" | "approve" | "reject" | "pay" | "cancel", user: AuthUser, extra?: { paymentMethod?: string; paymentDate?: string }) {
  const settings = await getSettings();
  return prisma.$transaction(async (tx) => {
    const rec = await tx.payrollRecord.findUnique({ where: { id } });
    if (!rec) throw new AppError("not_found", 404);
    const from = rec.status;
    const allowed: Record<string, string[]> = { submit: ["DRAFT"], approve: ["PENDING_APPROVAL"], reject: ["PENDING_APPROVAL"], pay: ["APPROVED"], cancel: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] };
    if (!allowed[action].includes(from)) throw new AppError("invalid_transition", 409, { from, action });
    let data: Prisma.PayrollRecordUpdateManyMutationInput = {};
    if (action === "submit") {
      if (D(rec.netPay).lessThan(0)) throw new AppError("payroll_negative", 422);
      data = settings.employees.payrollRequiresApproval ? { status: "PENDING_APPROVAL" } : { status: "APPROVED", approvedById: user.id, approvedAt: new Date() };
      if (settings.employees.payrollRequiresApproval) await notifyPermission(tx, "payroll.approve", { category: "APPROVAL", titleKey: "notif.payroll_pending", params: { number: rec.number }, link: `/payroll/${rec.id}`, dedupeKey: `PAY_PENDING:${rec.id}` });
    } else if (action === "approve") {
      assertNotSelfApproval(user, rec.createdById);
      data = { status: "APPROVED", approvedById: user.id, approvedAt: new Date() };
    } else if (action === "reject") {
      assertNotSelfApproval(user, rec.createdById);
      data = { status: "DRAFT" };
    } else if (action === "pay") {
      const method = (extra?.paymentMethod ?? "BANK_TRANSFER") as "CASH" | "BANK_TRANSFER";
      data = { status: "PAID", paymentMethod: method, paymentDate: extra?.paymentDate ? new Date(extra.paymentDate) : new Date() };
      if (method === "CASH") {
        const session = await tx.cashSession.findFirst({ where: { openedById: user.id, status: "OPEN" } });
        if (!session) throw new AppError("no_open_cash_session", 409);
        await tx.cashTransaction.create({ data: { sessionId: session.id, type: "PAYROLL", method: "CASH", amount: D(rec.netPay).negated(), referenceType: "PAYROLL", referenceId: rec.id, userId: user.id } });
      }
    } else data = { status: "CANCELLED" };
    const upd = await tx.payrollRecord.updateMany({ where: { id, status: from }, data });
    if (upd.count === 0) throw new AppError("concurrency_retry", 409);
    await audit({ userId: user.id, action: `PAYROLL_${action.toUpperCase()}`, entityType: "PayrollRecord", entityId: id, description: rec.number, before: { status: from }, after: { status: data.status, netPay: rec.netPay } }, tx);
    return { id, status: data.status };
  });
}
