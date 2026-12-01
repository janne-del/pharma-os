import type { Tx } from "@/lib/db";

/**
 * Atomically increments a named counter inside the caller's transaction and returns a
 * formatted document number, e.g. INV-2026-000123. The UPSERT row lock serialises concurrent callers.
 */
export async function nextNumber(tx: Tx, prefix: string, scope = String(new Date().getFullYear())) {
  const key = `${prefix}-${scope}`;
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("key", "value") VALUES (${key}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1
    RETURNING "value"`;
  const n = rows[0].value;
  return `${prefix}-${scope}-${String(n).padStart(6, "0")}`;
}
