# Architecture

## Overview
A single Next.js application hosts both the UI (React client components under `src/app/(app)`) and a REST API
(route handlers under `src/app/api`). All business logic lives in framework-independent services in
`src/server/services` and runs inside PostgreSQL transactions via Prisma. The UI never computes authoritative
financial or stock values — it only displays what the API returns.

```
src/
  app/(auth)/…            login, forgot/reset password
  app/(app)/…             authenticated pages (one folder per module)
  app/print/…             server-rendered print views (receipt, A4 invoice, reports, payslip, PO, statements, cash report, barcodes)
  app/api/…               93 REST endpoints, all wrapped by `api()` (auth, CSRF, RBAC, validation, errors)
  components/ui            design system (buttons, forms, tables, dialogs, drawers, toasts, charts, filters…)
  components/forms         reusable domain forms/dialogs
  server/                  auth, http wrapper, settings, audit, numbering, export, services/*
  i18n/                    ar.ts / en.ts dictionaries + translator
  lib/                     permissions catalog, prisma client, money helpers, client hooks/formatters, navigation
prisma/                    schema, migrations, seed
tests/                     vitest integration tests (real DB) + Playwright e2e
```

## Request pipeline (`src/server/http.ts`)
1. Session cookie (`pos_session`, httpOnly, SameSite=Lax, Secure in production) → `Session` row (token stored as SHA-256), idle timeout + absolute expiry, sliding refresh.
2. CSRF: every mutating request must send `X-CSRF-Token` equal to the session's token (double-submit via the readable `pos_csrf` cookie).
3. Permission check (`perm` option) — always server-side; UI hiding is cosmetic only.
4. Zod validation of the body → 422 with field errors.
5. Uniform JSON response `{ ok, data }` / `{ ok:false, error:{ code, params, fields } }`. Error codes are translated by the client (`errors.<code>`).

## Data model highlights (`prisma/schema.prisma`)
- **Batch-based stock.** `Batch.quantityAvailable` is authoritative; every change goes through `moveStock()`, a guarded
  `UPDATE … SET qty = qty + Δ WHERE qty + Δ >= 0 RETURNING`, and appends an `InventoryMovement` (previous/new qty, cost, reference, user, approver).
  Reconciliation (`Σ movements = quantityAvailable`) is reported and tested.
- **Money** uses `Decimal(14,2)` (unit costs `Decimal(14,4)`); arithmetic uses `Prisma.Decimal` server-side.
- **Ledgers:** supplier balances = `Σ SupplierTransaction.amount` (invoice +, payment/return −). Cash drawer = `Σ CashTransaction` (CASH method).
- **Numbering:** gap-free counters (`Counter`) incremented with an UPSERT row lock inside the business transaction (`INV-2026-000001`).
- **Multi-branch ready:** `Branch` with branch-scoped batches, movements, sales, registers, POs, receipts, expenses, adjustments, returns, transfers; users have branch assignments and the active branch lives on the session.

### Database-level guards (migration `integrity_guards`)
- `CHECK` constraints: non-negative stock, returned ≤ sold, positive quantities/amounts.
- Partial unique index: at most one `OPEN` cash session per register.
- Triggers make `AuditLog` and `InventoryMovement` append-only (UPDATE/DELETE raise an exception).
- `pg_trgm` indexes for fast medicine search.

## Critical business rules (where enforced)
| Rule | Enforcement |
|---|---|
| Never sell expired/quarantined/recalled/damaged batches | `eligibleBatchWhere()` (status ACTIVE and expiry > today + configurable block days); explicit batch selection is filtered the same way |
| FEFO | `allocateFEFO()` orders eligible batches by expiry; a line may span batches (one `SaleItem` per batch, cost captured per batch) |
| Atomic sale | one transaction: number → stock decrements → items → payments → cash txns → COGS → audit; any failure rolls back everything |
| No negative stock under concurrency | guarded UPDATE + DB CHECK (tested with parallel sales of the last units) |
| Duplicate submission | `Sale.clientRequestId` unique idempotency key; the POS keeps one key per checkout attempt; races return the winner |
| Discounts | per-role max %; above it needs `sales.discount_override` or supervisor credentials (verified server-side, must be a different user); reason required by policy; audited |
| Returns | must reference the original sale; guarded `returnedQuantity + q ≤ quantity`; only SALEABLE items from ACTIVE unexpired batches are restocked; return window / policy approval |
| Receiving | DRAFT receipt never touches stock; `confirmReceipt()` creates batches, movements, PO progress, price history, supplier ledger, cash payment |
| Adjustments | reason required; approval policy by direction/threshold; approver ≠ requester (four-eyes) |
| Workflows (PO, expenses, payroll, attendance corrections, swaps, cash review, transfers) | explicit state machines with guarded `updateMany(where: status = from)`; approver ≠ creator unless owner |
| Payroll | `Net = Base + Bonuses + Allowances − Approved deductions − Advances`; late deductions only if the policy is explicitly enabled, and still part of an approved record |
| Privilege escalation | users cannot change their own role/status/permissions; non-owners can only grant permissions they hold; the Owner role is locked |

## Accounting definitions (`src/server/services/reports.ts`)
- **Gross sales** = Σ qty × unit price (non-voided sales)
- **Net sales** = gross − discounts − refunds
- **COGS** = Σ batch unit cost × (qty sold − qty returned to saleable stock)
- **Gross profit** = net sales − COGS; **margin** = gross profit / net sales
- **Net operating result** = gross profit − approved/paid expenses − paid payroll (cash-basis approximation)
- Prices are tax-inclusive; included tax is reported separately. Revenue is never labelled as profit.

## Permissions
`src/lib/permissions.ts` defines 27 modules × actions (view/create/edit/delete/approve/export/print/manage plus specials such as
`sales.void`, `sales.discount_override`, `medicines.price`, `inventory.view_cost`, `employees.salary_view`, `cash.withdraw`).
Effective permissions = role permissions + per-user grants − per-user revocations. Default roles: Owner, Administrator,
Pharmacy Manager, Pharmacist, Cashier, Inventory Manager, Accountant — all editable except Owner.

## Localization
`src/i18n/{ar,en}.ts` — ~1,280 keys per language. Arabic is the default; `<html dir>` follows the user's preference. All UI text,
statuses, errors (by code), notifications (stored as key + params), report headers and exports are translated.
`tests/i18n.test.ts` fails the build if a key used in code or any enum value lacks a translation in either language.

## Security summary
bcrypt (cost 12) password hashing · DB-backed sessions with idle/absolute timeouts · CSRF tokens · login rate limiting and
account lockout · failed-login auditing · strict security headers & CSP · Zod input validation · Prisma parameterized
queries (raw SQL uses tagged templates only) · React output escaping · CSV/Excel formula-injection neutralisation ·
upload allow-list with magic-byte checks, size limit, random names, served only to authorised users · secrets only via
environment variables · audit scrubbing of password/token fields · append-only audit log.
