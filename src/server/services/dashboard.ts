import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { addDays, startOfToday } from "./inventory";
import { financialSummary, ymd } from "./reports";
import { hasPerm } from "@/lib/permissions";
import type { AuthUser } from "../auth";

const S = Prisma.sql;
const n = (v: unknown) => Number(v ?? 0);

async function salesTotals(start: Date, end: Date) {
  const [r] = await prisma.$queryRaw<{ total: Prisma.Decimal; count: number }[]>(S`
    SELECT COALESCE(SUM(total),0) AS total, COUNT(*)::int AS count FROM "Sale" WHERE status <> 'VOIDED' AND "createdAt" >= ${start} AND "createdAt" < ${end}`);
  return { total: n(r.total), count: r.count };
}

export async function dashboard(user: AuthUser, start: Date, end: Date) {
  const can = (p: string) => hasPerm(user.permissions, p);
  const today = startOfToday();
  const tomorrow = addDays(today, 1);
  const yesterday = addDays(today, -1);
  const weekStart = addDays(today, -((today.getDay() + 1) % 7)); // week starts Saturday (Egypt)
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const span = end.getTime() - start.getTime();
  const prevStart = new Date(start.getTime() - span);

  const out: Record<string, unknown> = { range: { from: start.toISOString(), to: addDays(end, -1).toISOString() } };

  if (can("sales.view_all") || can("reports.view")) {
    const [t, y, w, m, cur, prev] = await Promise.all([
      salesTotals(today, tomorrow), salesTotals(yesterday, today), salesTotals(weekStart, tomorrow), salesTotals(monthStart, tomorrow),
      salesTotals(start, end), salesTotals(prevStart, start),
    ]);
    const [ref] = await prisma.$queryRaw<{ amt: Prisma.Decimal; c: number }[]>(S`SELECT COALESCE(SUM("refundAmount"),0) AS amt, COUNT(*)::int AS c FROM "Return" WHERE "createdAt" >= ${start} AND "createdAt" < ${end}`);
    out.sales = {
      today: t.total.toFixed(2), yesterday: y.total.toFixed(2), week: w.total.toFixed(2), month: m.total.toFixed(2),
      period: cur.total.toFixed(2), invoices: cur.count, avgInvoice: cur.count ? (cur.total / cur.count).toFixed(2) : "0.00",
      growth: prev.total ? (((cur.total - prev.total) / prev.total) * 100).toFixed(1) : null,
      refunds: n(ref.amt).toFixed(2), refundCount: ref.c,
    };
    const trend = await prisma.$queryRaw<{ day: string; total: Prisma.Decimal; count: number; cogs: Prisma.Decimal }[]>(S`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, SUM(total) AS total, COUNT(*)::int AS count, SUM("costTotal") AS cogs
      FROM "Sale" WHERE status <> 'VOIDED' AND "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1 ORDER BY 1`);
    const tmap = new Map(trend.map((r) => [r.day, r]));
    const series: { day: string; sales: number; invoices: number; profit: number }[] = [];
    for (let d = new Date(start); d < end; d = addDays(d, 1)) {
      const k = ymd(d);
      const r = tmap.get(k);
      series.push({ day: k, sales: n(r?.total), invoices: r?.count ?? 0, profit: can("reports.financial") ? n(r?.total) - n(r?.cogs) : 0 });
    }
    out.salesTrend = series;
    out.byPayment = (await prisma.$queryRaw<{ method: string; amount: Prisma.Decimal }[]>(S`
      SELECT p.method::text AS method, SUM(p.amount - CASE WHEN p.method='CASH' THEN s."changeDue" ELSE 0 END) AS amount FROM "SalePayment" p JOIN "Sale" s ON s.id = p."saleId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${start} AND s."createdAt" < ${end} GROUP BY 1`)).map((r) => ({ method: r.method, amount: n(r.amount) }));
    out.topMedicines = (await prisma.$queryRaw<{ name: string; qty: number; amount: Prisma.Decimal }[]>(S`
      SELECT m.name, SUM(si.quantity)::int AS qty, SUM(si."lineTotal") AS amount FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${start} AND s."createdAt" < ${end} GROUP BY m.id ORDER BY qty DESC LIMIT 8`)).map((r) => ({ name: r.name, qty: r.qty, amount: n(r.amount) }));
    out.byCategory = (await prisma.$queryRaw<{ name: string; nameAr: string; amount: Prisma.Decimal }[]>(S`
      SELECT c.name, c."nameAr", SUM(si."lineTotal") AS amount FROM "SaleItem" si JOIN "Sale" s ON s.id = si."saleId" JOIN "Medicine" m ON m.id = si."medicineId" JOIN "MedicineCategory" c ON c.id = m."categoryId"
      WHERE s.status <> 'VOIDED' AND s."createdAt" >= ${start} AND s."createdAt" < ${end} GROUP BY c.id ORDER BY amount DESC`)).map((r) => ({ name: r.name, nameAr: r.nameAr, amount: n(r.amount) }));
  }

  if (can("reports.financial")) {
    out.profit = await financialSummary(start, end);
    out.monthlyExpenses = (await prisma.$queryRaw<{ month: string; amount: Prisma.Decimal }[]>(S`
      SELECT to_char(date_trunc('month', date), 'YYYY-MM') AS month, SUM(amount) AS amount FROM "Expense" WHERE status IN ('APPROVED','PAID') AND date >= ${ymd(addDays(monthStart, -150))}::date
      GROUP BY 1 ORDER BY 1`)).map((r) => ({ month: r.month, amount: n(r.amount) }));
  }

  if (can("inventory.view")) {
    const [inv] = await prisma.$queryRaw<{ products: number; units: bigint; value: Prisma.Decimal; expired_units: bigint; damaged_units: bigint; quarantined_units: bigint }[]>(S`
      SELECT (SELECT COUNT(*)::int FROM "Medicine" WHERE status='ACTIVE') AS products,
        COALESCE(SUM("quantityAvailable") FILTER (WHERE status='ACTIVE' AND "expiryDate" > ${today}),0) AS units,
        COALESCE(SUM("quantityAvailable" * "purchasePrice") FILTER (WHERE status='ACTIVE' AND "expiryDate" > ${today}),0) AS value,
        COALESCE(SUM("quantityAvailable") FILTER (WHERE status='EXPIRED' OR "expiryDate" <= ${today}),0) AS expired_units,
        COALESCE(SUM("quantityAvailable") FILTER (WHERE status='DAMAGED'),0) AS damaged_units,
        COALESCE(SUM("quantityAvailable") FILTER (WHERE status IN ('QUARANTINED','RECALLED')),0) AS quarantined_units
      FROM "Batch"`);
    const [lv] = await prisma.$queryRaw<{ low: number; out: number }[]>(S`
      SELECT COUNT(*) FILTER (WHERE stock > 0 AND stock <= reorder)::int AS low, COUNT(*) FILTER (WHERE stock = 0)::int AS out FROM (
        SELECT m.id, COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status='ACTIVE' AND b."expiryDate" > ${today}),0) AS stock, GREATEST(m."reorderLevel", m."minStock") AS reorder
        FROM "Medicine" m LEFT JOIN "Batch" b ON b."medicineId" = m.id WHERE m.status='ACTIVE' GROUP BY m.id) x`);
    const [ex] = await prisma.$queryRaw<{ expiring: number; expired: number }[]>(S`
      SELECT COUNT(*) FILTER (WHERE "expiryDate" > ${today} AND "expiryDate" <= ${addDays(today, 90)})::int AS expiring, COUNT(*) FILTER (WHERE "expiryDate" <= ${today})::int AS expired
      FROM "Batch" WHERE "quantityAvailable" > 0`);
    out.inventory = {
      products: inv.products, units: n(inv.units), value: can("inventory.view_cost") ? n(inv.value).toFixed(2) : null,
      lowStock: lv.low, outOfStock: lv.out, expiringBatches: ex.expiring, expiredBatches: ex.expired,
      expiredUnits: n(inv.expired_units), damagedUnits: n(inv.damaged_units), quarantinedUnits: n(inv.quarantined_units),
    };
  }

  if (can("employees.view") || can("attendance.view")) {
    const todayDate = new Date(`${ymd(today)}T00:00:00.000Z`);
    const [active, onShift, att, upcoming] = await Promise.all([
      prisma.employee.count({ where: { status: "ACTIVE" } }),
      prisma.attendanceRecord.count({ where: { date: todayDate, checkIn: { not: null }, checkOut: null } }),
      prisma.attendanceRecord.groupBy({ by: ["status"], where: { date: todayDate }, _count: true }),
      prisma.shiftAssignment.findMany({ where: { startAt: { gte: new Date() }, status: "SCHEDULED" }, include: { employee: { select: { fullName: true } }, template: { select: { name: true, nameAr: true } } }, orderBy: { startAt: "asc" }, take: 6 }),
    ]);
    const scheduledToday = await prisma.shiftAssignment.findMany({ where: { date: todayDate, status: { not: "CANCELLED" }, startAt: { lte: new Date() } }, select: { employeeId: true } });
    const presentIds = new Set((await prisma.attendanceRecord.findMany({ where: { date: todayDate, checkIn: { not: null } }, select: { employeeId: true } })).map((a) => a.employeeId));
    out.employees = {
      active, onShift,
      absentToday: new Set(scheduledToday.filter((s) => !presentIds.has(s.employeeId)).map((s) => s.employeeId)).size,
      attendance: Object.fromEntries(att.map((a) => [a.status, a._count])),
      upcoming: upcoming.map((u) => ({ id: u.id, employee: u.employee.fullName, template: u.template?.name ?? null, templateAr: u.template?.nameAr ?? null, startAt: u.startAt, endAt: u.endAt })),
    };
  }

  if (can("finance.view") || can("cash.view")) {
    const open = await prisma.cashSession.findMany({ where: { status: "OPEN" }, select: { id: true } });
    const [cashBal] = await prisma.$queryRaw<{ amt: Prisma.Decimal }[]>(S`SELECT COALESCE(SUM(amount),0) AS amt FROM "CashTransaction" WHERE method='CASH' AND "sessionId" = ANY(${open.map((o) => o.id)}::text[])`);
    const [todayPay] = await prisma.$queryRaw<{ cash: Prisma.Decimal; electronic: Prisma.Decimal }[]>(S`
      SELECT COALESCE(SUM(amount) FILTER (WHERE method='CASH'),0) AS cash, COALESCE(SUM(amount) FILTER (WHERE method<>'CASH'),0) AS electronic
      FROM "CashTransaction" WHERE type='SALE' AND "createdAt" >= ${today} AND "createdAt" < ${tomorrow}`);
    const [expT] = await prisma.$queryRaw<{ amt: Prisma.Decimal }[]>(S`SELECT COALESCE(SUM(amount),0) AS amt FROM "Expense" WHERE status IN ('APPROVED','PAID') AND date >= ${ymd(start)}::date AND date < ${ymd(end)}::date`);
    const [sup] = await prisma.$queryRaw<{ amt: Prisma.Decimal }[]>(S`SELECT COALESCE(SUM(amount),0) AS amt FROM "SupplierTransaction"`);
    const pendingReview = await prisma.cashSession.count({ where: { status: "CLOSED" } });
    out.finance = {
      cashBalance: n(cashBal.amt).toFixed(2), todayCashSales: n(todayPay.cash).toFixed(2), todayElectronic: n(todayPay.electronic).toFixed(2),
      expenses: n(expT.amt).toFixed(2), supplierOutstanding: n(sup.amt).toFixed(2), openSessions: open.length, pendingReview,
    };
  }

  if (can("audit.view") || can("reports.view")) {
    out.recent = await prisma.auditLog.findMany({
      where: { action: { in: ["SALE_CREATE", "SALE_VOID", "RECEIPT_CONFIRM", "STOCK_ADJUST_APPLY", "STOCK_ADJUST_APPROVE", "RETURN_CREATE", "SUPPLIER_PAYMENT", "CASH_CLOSE", "CASH_OPEN", "EXPENSE_PAY", "ATTENDANCE_CHECK_IN", "PAYROLL_PAY"] } },
      include: { user: { select: { displayName: true } } },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
  }

  const pending: Record<string, number> = {};
  if (can("adjustments.approve")) pending.adjustments = await prisma.stockAdjustment.count({ where: { status: "PENDING" } });
  if (can("purchase_orders.approve")) pending.purchaseOrders = await prisma.purchaseOrder.count({ where: { status: "PENDING_APPROVAL" } });
  if (can("expenses.approve")) pending.expenses = await prisma.expense.count({ where: { status: "PENDING_APPROVAL" } });
  if (can("payroll.approve")) pending.payroll = await prisma.payrollRecord.count({ where: { status: "PENDING_APPROVAL" } });
  if (can("attendance.approve")) pending.attendance = await prisma.attendanceCorrection.count({ where: { status: "PENDING" } });
  if (can("cash.approve")) pending.cash = await prisma.cashSession.count({ where: { status: "CLOSED" } });
  out.pending = pending;
  return out;
}
