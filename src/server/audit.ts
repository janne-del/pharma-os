import { prisma, type Tx } from "@/lib/db";
import { Prisma } from "@prisma/client";

export type AuditInput = {
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  description?: string;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  approvedById?: string | null;
  ip?: string | null;
  branchId?: string | null;
};

const SENSITIVE = /password|hash|token|secret|csrf/i;
function scrub(v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (Array.isArray(v)) return v.map(scrub);
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString();
    if (v instanceof Prisma.Decimal) return v.toString();
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? "[redacted]" : scrub(val);
    }
    return out;
  }
  if (typeof v === "bigint") return v.toString();
  return v;
}

/** Write an audit entry. Pass `tx` to make it part of the same atomic transaction. */
export async function audit(entry: AuditInput, tx?: Tx) {
  const db = tx ?? prisma;
  await db.auditLog.create({
    data: {
      userId: entry.userId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      description: entry.description,
      before: (scrub(entry.before) as Prisma.InputJsonValue) ?? undefined,
      after: (scrub(entry.after) as Prisma.InputJsonValue) ?? undefined,
      metadata: (scrub(entry.metadata) as Prisma.InputJsonValue) ?? undefined,
      approvedById: entry.approvedById ?? null,
      ip: entry.ip ?? null,
      branchId: entry.branchId ?? null,
    },
  });
}

/** Return only the keys whose values changed (for before/after logging). */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    const bv = before[k] instanceof Prisma.Decimal ? String(before[k]) : before[k];
    const av = after[k] instanceof Prisma.Decimal ? String(after[k]) : after[k];
    const bs = bv instanceof Date ? bv.toISOString() : JSON.stringify(bv);
    const as = av instanceof Date ? av.toISOString() : JSON.stringify(av);
    if (bs !== as) {
      b[k] = bv;
      a[k] = av;
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}
