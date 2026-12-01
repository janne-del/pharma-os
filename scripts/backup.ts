/** One-off backup: `npm run backup` (use from cron for scheduled backups). */
import { runBackup } from "../src/server/services/backup";
import { prisma } from "../src/lib/db";

runBackup("SCHEDULED")
  .then((r) => {
    console.log(`[backup] ${r.status} ${r.fileName}${r.error ? ` — ${r.error}` : ""}`);
    process.exitCode = r.status === "SUCCESS" ? 0 : 1;
  })
  .finally(() => prisma.$disconnect());
