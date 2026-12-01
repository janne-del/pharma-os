import { z } from "zod";
import { Prisma, PaymentMethod } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { D, ZERO, round2, sum } from "@/lib/money";
import { AppError } from "../errors";
import type { AuthUser } from "../auth";
import { getSettings } from "../settings";
import { audit } from "../audit";
import { nextNumber } from "../counter";
import { allocateFEFO, moveStock } from "./inventory";
import { verifyApprover } from "./approval";
import { hasPerm } from "@/lib/permissions";

const creds = z.object({ username: z.string().min(1), password: z.string().min(1) }).nullish();

export const saleInput = z.object({
  clientRequestId: z.string().min(8).max(64),
  customerId: z.string().nullish(),
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        quantity: z.number().int().positive().max(10000),
        discount: z.number().min(0).max(1e8).default(0), // line discount amount (EGP)
        batchId: z.string().nullish(),
        prescriptionRef: z.string().max(120).nullish(),
      }),
    )
    .min(1)
    .max(200),
  payments: z
    .array(
      z.object({
        method: z.nativeEnum(PaymentMethod),
        amount: z.number().positive().max(1e9),
        reference: z.string().max(120).nullish(),
      }),
    )
    .min(1)
    .max(6),
  discountReason: z.string().max(300).nullish(),
  notes: z.string().max(500).nullish(),
  approver: creds,
});
export type SaleInput = z.infer<typeof saleInput>;

export async function findOpenCashSession(tx: Tx, userId: string, branchId: string) {
  return tx.cashSession.findFirst({
    where: { status: "OPEN", openedById: userId, register: { branchId } },
    orderBy: { openedAt: "desc" },
  });
}

const saleInclude = {
  items: { include: { medicine: { select: { name: true, nameAr: true, strength: true, dosageForm: true } }, batch: { select: { batchNumber: true, expiryDate: true } } } },
  payments: true,
  customer: { select: { id: true, name: true, phone: true } },
  cashier: { select: { displayName: true } },
  returns: { select: { id: true, number: true, refundAmount: true, createdAt: true } },
} satisfies Prisma.SaleInclude;

export async function getSale(id: string) {
  return prisma.sale.findUnique({ where: { id }, include: saleInclude });
}

export async function createSale(input: SaleInput, user: AuthUser, branchId: string, ip?: string | null) {
  // 1) Idempotency: the same clientRequestId always returns the same sale (double-click / retry safe).
  const existing = await prisma.sale.findUnique({ where: { clientRequestId: input.clientRequestId }, include: saleInclude });
  if (existing) return { sale: existing, duplicate: true };

  const settings = await getSettings();
  const blockDays = settings.inventory.blockSaleDaysBeforeExpiry;

  for (const p of input.payments) {
    if (!settings.pos.paymentMethods.includes(p.method)) throw new AppError("payment_method_disabled", 422, { method: p.method });
  }

  const medIds = [...new Set(input.items.map((i) => i.medicineId))];
  const meds = await prisma.medicine.findMany({ where: { id: { in: medIds } } });
  const medMap = new Map(meds.map((m) => [m.id, m]));

  // 2) Server-side pricing (client prices are never trusted).
  let gross = ZERO;
  let discountTotal = ZERO;
  for (const it of input.items) {
    const m = medMap.get(it.medicineId);
    if (!m || m.status !== "ACTIVE") throw new AppError("medicine_unavailable", 422, { medicineId: it.medicineId });
    if (m.requiresPrescription && !it.prescriptionRef?.trim()) {
      throw new AppError("prescription_required", 422, { medicine: m.name });
    }
    const lineGross = D(m.sellingPrice).times(it.quantity);
    if (D(it.discount).greaterThan(lineGross)) throw new AppError("discount_exceeds_line", 422, { medicine: m.name });
    gross = gross.plus(lineGross);
    discountTotal = discountTotal.plus(it.discount);
  }
  gross = round2(gross);
  discountTotal = round2(discountTotal);
  const total = gross.minus(discountTotal);

  // 3) Discount policy.
  let discountApprover: AuthUser | null = null;
  if (discountTotal.greaterThan(0)) {
    if (!hasPerm(user.permissions, ["sales.discount", "sales.discount_override"])) throw new AppError("forbidden", 403, { perm: "sales.discount" });
    if (settings.pos.requireDiscountReason && !input.discountReason?.trim()) throw new AppError("discount_reason_required", 422);
    const pct = gross.isZero() ? 0 : Number(discountTotal.div(gross).times(100));
    if (pct > user.maxDiscountPercent + 1e-9 && !hasPerm(user.permissions, "sales.discount_override")) {
      discountApprover = await verifyApprover(input.approver, "sales.discount_override", user, (a) => a.maxDiscountPercent >= pct || a.roleKey === "owner");
    }
  }

  // 4) Payments: non-cash cannot exceed total; change only from cash.
  const paid = round2(sum(input.payments.map((p) => p.amount)));
  if (paid.lessThan(total)) throw new AppError("payment_insufficient", 422, { total: total.toFixed(2), paid: paid.toFixed(2) });
  const cashPaid = sum(input.payments.filter((p) => p.method === "CASH").map((p) => p.amount));
  const change = paid.minus(total);
  if (change.greaterThan(cashPaid)) throw new AppError("change_exceeds_cash", 422);

  try {
    const sale = await prisma.$transaction(
      async (tx) => {
        const session = await findOpenCashSession(tx, user.id, branchId);
        if (!session && settings.pos.requireOpenCashSession) throw new AppError("no_open_cash_session", 409);

        const invoiceNumber = await nextNumber(tx, settings.pos.invoicePrefix || "INV");
        const created = await tx.sale.create({
          data: {
            invoiceNumber,
            clientRequestId: input.clientRequestId,
            branchId,
            cashSessionId: session?.id ?? null,
            customerId: input.customerId || null,
            cashierId: user.id,
            subtotal: gross,
            discountTotal,
            taxTotal: ZERO,
            total,
            costTotal: ZERO,
            paidTotal: paid,
            changeDue: change,
            discountReason: input.discountReason || null,
            discountApprovedById: discountApprover?.id ?? null,
            notes: input.notes || null,
          },
        });

        // 5) Stock: FEFO allocation with guarded decrements. Any failure rolls back everything.
        let costTotal = ZERO;
        let taxTotal = ZERO;
        for (const it of input.items) {
          const m = medMap.get(it.medicineId)!;
          const allocations = await allocateFEFO(tx, {
            branchId,
            medicineId: m.id,
            quantity: it.quantity,
            blockDays,
            batchId: it.batchId,
            userId: user.id,
            referenceType: "SALE",
            referenceId: created.id,
            medicineName: m.name,
          });
          let discountLeft = D(it.discount);
          allocations.forEach((a, idx) => {
            const last = idx === allocations.length - 1;
            const share = last ? discountLeft : round2(D(it.discount).times(a.quantity).div(it.quantity));
            discountLeft = discountLeft.minus(share);
            (a as typeof a & { discount: Prisma.Decimal }).discount = share;
          });
          for (const a of allocations as (typeof allocations[number] & { discount: Prisma.Decimal })[]) {
            const lineTotal = round2(D(m.sellingPrice).times(a.quantity).minus(a.discount));
            const rate = D(m.taxRate);
            const tax = rate.isZero() ? ZERO : round2(lineTotal.times(rate).div(rate.plus(100))); // prices are tax-inclusive
            taxTotal = taxTotal.plus(tax);
            costTotal = costTotal.plus(D(a.unitCost).times(a.quantity));
            await tx.saleItem.create({
              data: {
                saleId: created.id,
                medicineId: m.id,
                batchId: a.batchId,
                quantity: a.quantity,
                unitPrice: m.sellingPrice,
                discount: a.discount,
                taxAmount: tax,
                lineTotal,
                unitCost: a.unitCost,
                prescriptionRef: it.prescriptionRef || null,
              },
            });
          }
        }

        // 6) Payments + cash register effects.
        for (const p of input.payments) {
          await tx.salePayment.create({ data: { saleId: created.id, method: p.method, amount: p.amount, reference: p.reference || null } });
        }
        if (session) {
          for (const p of input.payments) {
            const amount = p.method === "CASH" ? D(p.amount).minus(change) : D(p.amount);
            if (amount.isZero()) continue;
            await tx.cashTransaction.create({
              data: { sessionId: session.id, type: "SALE", method: p.method, amount, referenceType: "SALE", referenceId: created.id, userId: user.id },
            });
          }
        }

        await tx.sale.update({ where: { id: created.id }, data: { costTotal: round2(costTotal), taxTotal: round2(taxTotal) } });

        await audit(
          {
            userId: user.id,
            action: "SALE_CREATE",
            entityType: "Sale",
            entityId: created.id,
            description: invoiceNumber,
            after: { total: total.toFixed(2), discount: discountTotal.toFixed(2), items: input.items.length, payments: input.payments },
            approvedById: discountApprover?.id,
            ip,
            branchId,
          },
          tx,
        );
        if (discountTotal.greaterThan(0)) {
          await audit(
            {
              userId: user.id,
              action: "DISCOUNT_APPLIED",
              entityType: "Sale",
              entityId: created.id,
              description: input.discountReason ?? undefined,
              after: { discount: discountTotal.toFixed(2), gross: gross.toFixed(2) },
              approvedById: discountApprover?.id,
              ip,
              branchId,
            },
            tx,
          );
        }
        return created;
      },
      { timeout: 20000, maxWait: 10000 },
    );
    return { sale: (await getSale(sale.id))!, duplicate: false };
  } catch (e) {
    // Lost the idempotency race: return the winner.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const s = await prisma.sale.findUnique({ where: { clientRequestId: input.clientRequestId }, include: saleInclude });
      if (s) return { sale: s, duplicate: true };
    }
    throw e;
  }
}

/** Void a completed sale: restores stock to original batches, reverses cash, preserves history. */
export async function voidSale(saleId: string, reason: string, user: AuthUser, ip?: string | null) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { items: true, payments: true, returns: true } });
    if (!sale) throw new AppError("not_found", 404);
    if (sale.status !== "COMPLETED") throw new AppError("sale_not_voidable", 409, { status: sale.status });
    if (sale.returns.length > 0) throw new AppError("sale_has_returns", 409);
    // Guard against concurrent void.
    const upd = await tx.sale.updateMany({
      where: { id: saleId, status: "COMPLETED" },
      data: { status: "VOIDED", voidedAt: new Date(), voidedById: user.id, voidReason: reason },
    });
    if (upd.count === 0) throw new AppError("sale_not_voidable", 409);
    for (const it of sale.items) {
      await moveStock(tx, { batchId: it.batchId, delta: it.quantity, type: "SALE_VOID", userId: user.id, referenceType: "SALE", referenceId: sale.id, notes: reason });
    }
    const session = (await findOpenCashSession(tx, user.id, sale.branchId)) ??
      (sale.cashSessionId ? await tx.cashSession.findFirst({ where: { id: sale.cashSessionId, status: "OPEN" } }) : null);
    const txns = sale.cashSessionId ? await tx.cashTransaction.findMany({ where: { referenceType: "SALE", referenceId: sale.id, type: "SALE" } }) : [];
    if (txns.length) {
      const cashTxn = txns.find((t) => t.method === "CASH");
      if (cashTxn && !session) throw new AppError("no_open_cash_session", 409);
      for (const t of txns) {
        await tx.cashTransaction.create({
          data: { sessionId: session?.id ?? t.sessionId, type: "REFUND", method: t.method, amount: D(t.amount).negated(), referenceType: "SALE_VOID", referenceId: sale.id, userId: user.id, notes: reason },
        });
      }
    }
    await audit({ userId: user.id, action: "SALE_VOID", entityType: "Sale", entityId: sale.id, description: `${sale.invoiceNumber}: ${reason}`, before: { status: "COMPLETED", total: sale.total }, after: { status: "VOIDED" }, ip, branchId: sale.branchId }, tx);
    return { id: sale.id, status: "VOIDED" };
  });
}
