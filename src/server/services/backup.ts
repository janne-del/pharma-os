import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { getSettings } from "../settings";
import { audit } from "../audit";

export function backupDir() {
  return path.resolve(process.env.BACKUP_DIR || "./backups");
}

/**
 * Runs pg_dump (custom format, compressed) into BACKUP_DIR and records the result.
 * A BackupRecord is marked SUCCESS only after the file exists and its checksum is computed.
 */
export async function runBackup(trigger: "MANUAL" | "SCHEDULED", userId?: string) {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `pharma-os-${stamp}.dump`;
  const file = path.join(dir, fileName);
  const rec = await prisma.backupRecord.create({ data: { fileName, trigger, createdById: userId ?? null } });
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.delete("schema");
  try {
    await new Promise<void>((resolve, reject) => {
      const p = spawn(process.env.PG_DUMP_PATH || "pg_dump", ["--format=custom", "--no-owner", "--file", file, url.toString()], { stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      p.stderr.on("data", (d) => (err += d.toString()));
      p.on("error", reject);
      p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err.replace(/postgres(ql)?:\/\/[^\s]+/g, "[db-url]").slice(0, 500) || `pg_dump exited ${code}`))));
    });
    fs.chmodSync(file, 0o600);
    const buf = fs.readFileSync(file);
    const checksum = crypto.createHash("sha256").update(buf).digest("hex");
    const done = await prisma.backupRecord.update({ where: { id: rec.id }, data: { status: "SUCCESS", sizeBytes: BigInt(buf.length), checksum, finishedAt: new Date() } });
    await audit({ userId, action: "BACKUP_CREATE", entityType: "BackupRecord", entityId: rec.id, description: fileName, after: { size: buf.length, trigger } });
    await pruneBackups();
    return done;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return prisma.backupRecord.update({ where: { id: rec.id }, data: { status: "FAILED", error: msg, finishedAt: new Date() } });
  }
}

export async function pruneBackups() {
  const s = await getSettings();
  const cutoff = new Date(Date.now() - s.backup.retentionDays * 86400_000);
  const old = await prisma.backupRecord.findMany({ where: { status: "SUCCESS", startedAt: { lt: cutoff } } });
  for (const b of old) {
    const f = path.join(backupDir(), b.fileName);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  return old.length;
}

/** Backup-file existence check so the UI never claims a backup that is not on disk. */
export function backupFileExists(fileName: string) {
  return fs.existsSync(path.join(backupDir(), path.basename(fileName)));
}
