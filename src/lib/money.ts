import { Prisma } from "@prisma/client";

export const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
export const ZERO = new Prisma.Decimal(0);
export const round2 = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const sum = (arr: Prisma.Decimal.Value[]) => arr.reduce<Prisma.Decimal>((a, b) => a.plus(D(b)), ZERO);
/** Serialise Decimal to string for JSON (exact). */
export const s2 = (d: Prisma.Decimal.Value | null | undefined) => round2(D(d)).toFixed(2);
