# Backup & Recovery

## What is backed up
A full logical dump of the PostgreSQL database (`pg_dump --format=custom`), which contains every table:
sales, batches, stock movements, ledgers, audit logs, users and settings. Uploaded attachments live in
`UPLOAD_DIR` and must be backed up separately at file level (e.g. `rsync`/object storage).

## How backups are created
| Trigger | How |
|---|---|
| Manual | *Settings → Backup & recovery → Back up now* (requires `backups.create`) or `npm run backup` |
| Scheduled | `npm run jobs` (long-running process) runs the daily backup at the hour in *Settings → Backup* (`cron` field, `m h * * *`). Alternatively add a system cron entry: `15 2 * * * cd /srv/pharma-os && npm run backup` |

A `BackupRecord` is marked **SUCCESS only after** `pg_dump` exits 0, the file exists on disk and its SHA-256
checksum has been computed. The UI also re-checks that the file still exists and flags it otherwise — the system
never claims a backup that is not actually there. Files older than the configured retention are pruned after each
successful backup. Files are written with mode `0600` inside a `0700` directory.

## Secure storage (required for production)
1. Copy each dump off the server daily (another machine / cloud bucket), **encrypted**, e.g.
   `gpg --encrypt --recipient backups@pharmacy backups/<file>.dump`.
2. Keep at least 30 daily + 12 monthly copies off-site.
3. Restrict access to backups the same way as the production database — they contain all business data.

## Restore procedure
```bash
# 0. Pick the dump and verify its checksum matches the value shown in Settings → Backup
sha256sum backups/pharma-os-<timestamp>.dump

# 1. Stop the application and the job runner
systemctl stop pharma-os pharma-os-jobs   # or: pm2 stop all

# 2. Restore into a NEW, EMPTY database (never over the live one)
createdb -O pharma pharma_os_restore
pg_restore --no-owner --role=pharma --dbname=pharma_os_restore backups/pharma-os-<timestamp>.dump

# 3. Sanity-check the restored data
psql pharma_os_restore -c 'SELECT COUNT(*) FROM "Sale"; SELECT MAX("createdAt") FROM "AuditLog";'
psql pharma_os_restore -c 'SELECT COUNT(*) AS unreconciled FROM (SELECT b.id FROM "Batch" b LEFT JOIN "InventoryMovement" m ON m."batchId" = b.id GROUP BY b.id HAVING b."quantityAvailable" <> COALESCE(SUM(m.quantity),0)) x;'

# 4. Point DATABASE_URL at pharma_os_restore (or rename databases), apply any newer migrations, start
npx prisma migrate deploy
systemctl start pharma-os pharma-os-jobs
```
Then restore `UPLOAD_DIR` from its file backup.

## Test the procedure
Restore the latest backup into a scratch database at least monthly and run the sanity queries above.
