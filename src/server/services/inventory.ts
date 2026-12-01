import { Prisma, MovementType } from "@prisma/client";
import type { Tx } from "@/lib/db";
import { AppError } from "../errors";

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
export function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Earliest expiry date (exclusive) that is still saleable. */
export function saleableExpiryFloor(blockDaysBeforeExpiry: number) {
  return addDays(startOfToday(), blockDaysBeforeExpiry);
}

/** Prisma filter for batches eligible for sale. Expired/quarantined/recalled/damaged are never eligible. */
export function eligibleBatchWhere(branchId: string, blockDays: number): Prisma.BatchWhereInput {
  return {
    branchId,
    status: "ACTIVE",
    quantityAvailable: { gt: 0 },
    expiryDate: { gt: saleableExpiryFloor(blockDays) },
  };
}

type MoveInput = {
  batchId: string;
  delta: number; // signed
  type: MovementType;
  userId?: string | null;
  referenceType?: string;
  referenceId?: string;
  notes?: string | null;
  approvedById?: string | null;
};

/**
 * The ONLY way stock changes. Atomically applies a signed delta with a guarded UPDATE
 * (never below zero, safe under concurrency) and appends an InventoryMovement.
 */
export async function moveStock(tx: Tx, m: MoveInput) {
  if (!Number.isInteger(m.delta)) throw new AppError("invalid_quantity", 422);
  const rows = await tx.$queryRaw<
    { quantityAvailable: number; medicineId: string; branchId: string; purchasePrice: Prisma.Decimal }[]
  >`
    UPDATE "Batch" SET "quantityAvailable" = "quantityAvailable" + ${m.delta}, "updatedAt" = now()
    WHERE "id" = ${m.batchId} AND "quantityAvailable" + ${m.delta} >= 0
    RETURNING "quantityAvailable", "medicineId", "branchId", "purchasePrice"`;
  if (rows.length === 0) throw new AppError("insufficient_stock", 409, { batchId: m.batchId });
  const r = rows[0];
  await tx.inventoryMovement.create({
    data: {
      branchId: r.branchId,
      medicineId: r.medicineId,
      batchId: m.batchId,
      type: m.type,
      quantity: m.delta,
      previousQty: r.quantityAvailable - m.delta,
      newQty: r.quantityAvailable,
      unitCost: r.purchasePrice,
      referenceType: m.referenceType,
      referenceId: m.referenceId,
      userId: m.userId ?? null,
      approvedById: m.approvedById ?? null,
      notes: m.notes ?? null,
    },
  });
  return r.quantityAvailable;
}

export type Allocation = { batchId: string; quantity: number; unitCost: Prisma.Decimal; expiryDate: Date };

/**
 * FEFO allocation (First-Expiry-First-Out) of `quantity` units of a medicine, decrementing stock.
 * If `batchId` is given, only that batch is used (it must still be eligible).
 */
export async function allocateFEFO(
  tx: Tx,
  opts: {
    branchId: string;
    medicineId: string;
    quantity: number;
    blockDays: number;
    batchId?: string | null;
    userId: string;
    referenceType: string;
    referenceId: string;
    medicineName?: string;
  },
): Promise<Allocation[]> {
  const where: Prisma.BatchWhereInput = {
    ...eligibleBatchWhere(opts.branchId, opts.blockDays),
    medicineId: opts.medicineId,
    ...(opts.batchId ? { id: opts.batchId } : {}),
  };
  const batches = await tx.batch.findMany({ where, orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }] });
  let remaining = opts.quantity;
  const out: Allocation[] = [];
  for (const b of batches) {
    if (remaining <= 0) break;
    // Re-read inside the loop: a concurrent sale may have consumed part of this batch.
    const fresh = await tx.batch.findUnique({ where: { id: b.id }, select: { quantityAvailable: true } });
    const take = Math.min(remaining, fresh?.quantityAvailable ?? 0);
    if (take <= 0) continue;
    try {
      await moveStock(tx, {
        batchId: b.id,
        delta: -take,
        type: "SALE",
        userId: opts.userId,
        referenceType: opts.referenceType,
        referenceId: opts.referenceId,
      });
    } catch (e) {
      if (e instanceof AppError && e.code === "insufficient_stock") continue;
      throw e;
    }
    out.push({ batchId: b.id, quantity: take, unitCost: b.purchasePrice, expiryDate: b.expiryDate });
    remaining -= take;
  }
  if (remaining > 0) {
    throw new AppError("insufficient_stock", 409, {
      medicine: opts.medicineName ?? opts.medicineId,
      requested: opts.quantity,
      available: opts.quantity - remaining,
    });
  }
  return out;
}

/** Saleable stock per medicine (sum of eligible batches). */
export async function saleableStock(tx: Tx, branchId: string, medicineIds: string[], blockDays: number) {
  if (medicineIds.length === 0) return new Map<string, number>();
  const rows = await tx.batch.groupBy({
    by: ["medicineId"],
    where: { ...eligibleBatchWhere(branchId, blockDays), medicineId: { in: medicineIds } },
    _sum: { quantityAvailable: true },
  });
  return new Map(rows.map((r) => [r.medicineId, r._sum.quantityAvailable ?? 0]));
}
