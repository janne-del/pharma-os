import { Prisma, NotificationPriority } from "@prisma/client";
import { prisma, type Tx } from "@/lib/db";
import { getSettings } from "../settings";
import { addDays, startOfToday } from "./inventory";

type N = { category: string; titleKey: string; params?: Record<string, unknown>; link?: string; priority?: NotificationPriority; dedupeKey?: string };

/** Users (active) holding a permission through role or user grant, minus revocations. */
export async function usersWithPermission(db: Tx, perm: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM "User" u
    JOIN "Role" r ON r.id = u."roleId"
    WHERE u.status = 'ACTIVE' AND (
      (EXISTS (SELECT 1 FROM "RolePermission" rp WHERE rp."roleId" = r.id AND rp."permissionKey" = ${perm})
        AND NOT EXISTS (SELECT 1 FROM "UserPermission" up WHERE up."userId" = u.id AND up."permissionKey" = ${perm} AND up.granted = false))
      OR EXISTS (SELECT 1 FROM "UserPermission" up WHERE up."userId" = u.id AND up."permissionKey" = ${perm} AND up.granted = true)
    )`;
  return rows.map((r) => r.id);
}

/** In-app notification for each holder of `perm`. dedupeKey prevents duplicates per user. */
export async function notifyPermission(db: Tx, perm: string, n: N) {
  const ids = await usersWithPermission(db, perm);
  if (!ids.length) return 0;
  const res = await db.notification.createMany({
    data: ids.map((userId) => ({ userId, category: n.category, titleKey: n.titleKey, params: (n.params ?? {}) as Prisma.InputJsonValue, link: n.link, priority: n.priority ?? "NORMAL", dedupeKey: n.dedupeKey })),
    skipDuplicates: true,
  });
  // External channels (email/SMS/WhatsApp) are dispatched by src/server/services/channels.ts when configured.
  return res.count;
}

let lastRun = 0;
/** Generates stock / expiry / supplier / approval alerts. Idempotent per day via dedupe keys. */
export async function runAlerts(force = false) {
  if (!force && Date.now() - lastRun < 10 * 60_000) return { skipped: true };
  lastRun = Date.now();
  const settings = await getSettings();
  const day = new Date().toISOString().slice(0, 10);
  const today = startOfToday();
  let created = 0;

  // Mark batches whose expiry date passed as EXPIRED (never silently disposed — stock stays recorded).
  const expired = await prisma.batch.updateMany({ where: { status: "ACTIVE", expiryDate: { lte: today } }, data: { status: "EXPIRED" } });

  if (settings.notifications.lowStock) {
    const rows = await prisma.$queryRaw<{ id: string; name: string; stock: bigint; reorder: number }[]>`
      SELECT m.id, m.name, COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > ${today}), 0) AS stock,
             GREATEST(m."reorderLevel", m."minStock") AS reorder
      FROM "Medicine" m LEFT JOIN "Batch" b ON b."medicineId" = m.id
      WHERE m.status = 'ACTIVE'
      GROUP BY m.id HAVING COALESCE(SUM(b."quantityAvailable") FILTER (WHERE b.status = 'ACTIVE' AND b."expiryDate" > ${today}), 0) <= GREATEST(m."reorderLevel", m."minStock")
      LIMIT 500`;
    for (const r of rows) {
      const out = Number(r.stock) === 0;
      created += await notifyPermission(prisma, "inventory.view", {
        category: out ? "OUT_OF_STOCK" : "LOW_STOCK",
        titleKey: out ? "notif.out_of_stock" : "notif.low_stock",
        params: { medicine: r.name, qty: Number(r.stock) },
        link: `/medicines/${r.id}`,
        priority: out ? "HIGH" : "NORMAL",
        dedupeKey: `${out ? "OOS" : "LOW"}:${r.id}:${day}`,
      });
    }
  }
  if (settings.notifications.expiry) {
    const soon = await prisma.batch.findMany({
      where: { status: "ACTIVE", quantityAvailable: { gt: 0 }, expiryDate: { gt: today, lte: addDays(today, settings.inventory.nearExpiryAlertDays) } },
      include: { medicine: { select: { name: true } } },
      take: 500,
    });
    for (const b of soon) {
      const days = Math.ceil((b.expiryDate.getTime() - today.getTime()) / 86400_000);
      created += await notifyPermission(prisma, "expiry.view", {
        category: "EXPIRY", titleKey: "notif.expiring", params: { medicine: b.medicine.name, batch: b.batchNumber, days }, link: "/expiry", priority: days <= 30 ? "HIGH" : "NORMAL", dedupeKey: `EXP:${b.id}:${days <= 30 ? "30" : "N"}`,
      });
    }
    const exp = await prisma.batch.findMany({ where: { status: "EXPIRED", quantityAvailable: { gt: 0 } }, include: { medicine: { select: { name: true } } }, take: 500 });
    for (const b of exp) {
      created += await notifyPermission(prisma, "expiry.view", { category: "EXPIRY", titleKey: "notif.expired", params: { medicine: b.medicine.name, batch: b.batchNumber, qty: b.quantityAvailable }, link: "/expiry", priority: "CRITICAL", dedupeKey: `EXPD:${b.id}` });
    }
  }
  return { created, expiredMarked: expired.count };
}
