# PHARMA OS — Pharmacy Management System

A full-stack pharmacy operations platform for Egyptian pharmacies: POS, batch-level inventory with FEFO and
expiry control, purchasing and goods receiving, suppliers, employees, attendance, shifts, payroll, cash registers,
expenses, finance, reporting, audit logs, notifications, roles & permissions and backups.
Arabic (RTL, default) and English (LTR). Currency: EGP.

**Stack:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · PostgreSQL 14+ · Prisma 6 · Zod · Recharts · Vitest · Playwright

---

## Quick start (development)

Prerequisites: Node.js 20+ (22 recommended), PostgreSQL 14+ with `pg_dump`/`pg_restore` on the PATH.

```bash
# 1. Install
npm install

# 2. Create a database and user (example)
sudo -u postgres psql -c "CREATE USER pharma WITH PASSWORD 'change-me' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE pharma_os OWNER pharma;"

# 3. Configure
cp .env.example .env        # then edit DATABASE_URL, APP_URL, TZ

# 4. Create the schema (all migrations, incl. DB-level integrity guards)
npm run db:migrate

# 5. Seed roles, permissions, defaults and the owner account
SEED_OWNER_PASSWORD='YourStrongPass1' npm run db:seed
#   …or with clearly labelled [DEMO] sample data (medicines, suppliers, staff, stock, sales):
SEED_OWNER_PASSWORD='YourStrongPass1' npm run db:seed:demo

# 6. Run
npm run dev                  # http://localhost:3000  (sign in as "owner")
npm run jobs                 # optional, separate terminal: alerts, auto-expiry, scheduled backups
```

If `SEED_OWNER_PASSWORD` is not set, a random password is generated, printed once, and must be changed at first login.
Demo users (only with `db:seed:demo`): `sara` (manager), `omar` (pharmacist), `nour` (cashier), `youssef` (inventory),
`heba` (accountant) — password `Demo12345` unless `SEED_DEMO_PASSWORD` is set. All demo records are prefixed `[DEMO]`.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop / build / serve production |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit + integration tests against a real PostgreSQL test DB (`TEST_DATABASE_URL`, default `pharma_os_test`) |
| `npm run test:e2e` | Browser end-to-end POS flow (needs a running app with demo data) |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`) |
| `npm run db:seed` / `db:seed:demo` | Seed base data / with demo data (idempotent) |
| `npm run jobs` | Background runner: stock/expiry/supplier/absence alerts, expired-batch marking, daily backup, session cleanup |
| `npm run backup` | One-off database backup (for cron) |

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — modules, data model, business rules, permissions, accounting definitions, security
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — production deployment
- [`docs/BACKUP_RECOVERY.md`](docs/BACKUP_RECOVERY.md) — backups, retention, restore procedure
- [`docs/PROGRESS.md`](docs/PROGRESS.md) — module status, tests, migrations, known limitations

## Important notice

This software supports operational record keeping. It does **not** make clinical or prescribing decisions and does not
replace a licensed pharmacist. Validate it against your processes and applicable Egyptian regulations before production use.
