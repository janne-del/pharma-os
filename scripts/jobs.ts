/**
 * Background job runner (run as a separate process: `npm run jobs`).
 *  - every 15 min: stock / expiry alerts and auto-marking expired batches
 *  - daily at the configured hour: database backup (if enabled in settings)
 *  - hourly: purge expired sessions & reset tokens
 */
import { runAlerts } from "../src/server/services/notifications";
import { runBackup } from "../src/server/services/backup";
import { getSettings } from "../src/server/settings";
import { prisma } from "../src/lib/db";

let lastBackupDay = "";
async function tick() {
  const now = new Date();
  try {
    const a = await runAlerts(true);
    console.log(`[jobs] ${now.toISOString()} alerts`, a);
  } catch (e) { console.error("[jobs] alerts failed", e); }
  try {
    const s = await getSettings();
    // cron format "m h * * *" — only the daily minute/hour form is interpreted here.
    const [m, h] = s.backup.cron.split(" ").map(Number);
    const day = now.toISOString().slice(0, 10);
    if (s.backup.enabled && lastBackupDay !== day && (now.getHours() > h || (now.getHours() === h && now.getMinutes() >= m))) {
      const done = await prisma.backupRecord.findFirst({ where: { trigger: "SCHEDULED", status: "SUCCESS", startedAt: { gte: new Date(`${day}T00:00:00`) } } });
      if (!done) {
        const r = await runBackup("SCHEDULED");
        console.log(`[jobs] backup ${r.status} ${r.fileName}`);
      }
      lastBackupDay = day;
    }
  } catch (e) { console.error("[jobs] backup failed", e); }
  try {
    await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
    await prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } });
  } catch (e) { console.error("[jobs] cleanup failed", e); }
}

tick();
setInterval(tick, 15 * 60_000);
