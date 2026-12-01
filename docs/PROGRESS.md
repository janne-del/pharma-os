# Progress tracker

_Last updated: 2026-12-01_

## Module status
| # | Module | Status | Notes |
|---|---|---|---|
| 1 | Dashboard | ✅ Done | Sales/profit/inventory/staff/finance widgets, 7 charts, recent activity, pending approvals, date presets + custom range; all from DB |
| 2 | POS | ✅ Done | Barcode (keyboard-wedge) + search, FEFO auto/manual batch, Rx reference, line discounts with supervisor override, mixed payments, change, idempotent checkout, hold/resume carts, customer, receipt (58/80 mm) & A4 invoice |
| 3 | Medicines | ✅ Done | CRUD, archive/restore, duplicate detection, price change with reason + history, categories, CSV/XLSX import (dry-run), export, barcode labels |
| 4 | Inventory | ✅ Done | Stock overview from batches, low/out/blocked filters, valuation, movements log, export |
| 5 | Batches | ✅ Done | List/detail, status (quarantine/recall/damage/release), location, ledger reconciliation check |
| 6 | Expiry management | ✅ Done | Configurable windows, expired view, quarantine, removal (adjustment), return-to-supplier, export/print, auto-expiry marking |
| 7 | Stock adjustments | ✅ Done | Increase/decrease/damage/expired/missing/count-correction, reason, policy-based approval (four-eyes) |
| 8 | Purchases (goods receiving) | ✅ Done | Draft → confirm, partial deliveries, batches/expiry/damaged/discrepancy/actual cost, new selling price, payment at receipt |
| 9 | Purchase orders | ✅ Done | Draft/submit/approve(threshold)/reject/send/receive/cancel, printable PO |
| 10 | Suppliers | ✅ Done | CRUD/archive, ledger balance, statement with running balance (export/print), payments, price history, returns |
| 11 | Employees | ✅ Done | Profiles, restricted salary/notes, performance (30d), attendance/shift/payroll tabs, link to login account |
| 12 | Attendance | ✅ Done | Self & on-behalf check-in/out, late/early/worked minutes, manual absence/leave, corrections with approval, auto-absence job |
| 13 | Shifts | ✅ Done | Templates (incl. overnight), weekly/monthly grid, bulk assignment, conflict detection, coverage/understaffing, swap requests & approval |
| 14 | Payroll | ✅ Done | Generate per period, adjustments, net formula, submit/approve/pay/cancel, payslip; optional approved late-deduction policy |
| 15 | Finance | ✅ Done | Income-statement style summary with explicit definitions, payment methods, cash movements, supplier payables |
| 16 | Cash registers | ✅ Done | Open (one per register/user), deposits, withdrawals (approval), denomination count, close with discrepancy, review, closing report |
| 17 | Expenses | ✅ Done | Draft/submit/approve(threshold)/reject/pay (cash drawer), secure attachments, export |
| 18 | Reports & analytics | ✅ Done | 35 reports (sales, profit, inventory, purchases, suppliers, employees, finance) with filters, totals, Excel/CSV/print-to-PDF |
| 19 | Returns | ✅ Done | Against original invoice, condition-based restocking, window/approval policy, refund via cash drawer |
| 20 | Notifications | ✅ Done | In-app center, read/unread, priority, category, links; generators for stock, expiry, approvals, cash, attendance, swaps, supplier dues |
| 21 | Audit logs | ✅ Done | Append-only (DB trigger), search/date/user/action/entity filters, before/after detail, export |
| 22 | Settings | ✅ Done | General, POS, inventory, staff & approvals, security, notifications, users, roles & permission matrix, per-user overrides, branches, backups |
| — | Customers (optional) | ✅ Done | Toggle in settings; minimal personal data; history |
| — | Multi-branch & transfers | ✅ Done (basic) | Branch-scoped stock/sales/cash/purchasing; branch switching; transfer request → approve → dispatch → receive (with discrepancies) |
| — | Auth | ✅ Done | Login, logout, lockout, rate limit, forced password change, password change, reset tokens, admin reset, session revoke |
| — | Backup & recovery | ✅ Done | pg_dump with checksum, retention, manual/scheduled, documented & tested restore |

## Tests (`npm test`, `npm run test:e2e`)
43 integration/unit tests against a real PostgreSQL database + 1 browser end-to-end flow — all passing.
Covered scenarios include: FEFO allocation · expired/quarantined/recalled batches never sold · idempotent duplicate
submission · **concurrent sale of the final units (exactly one succeeds, stock never negative)** · mixed payments & change ·
Rx requirement · discount limit & supervisor approval (wrong password, self-approval) · open-cash-session requirement ·
void restores stock & reverses cash · returns exceeding sold qty · damaged items not restocked · return window approval ·
receipt draft doesn't touch stock · expired goods rejected · PO four-eyes & partial receiving · supplier ledger balance &
supplier return · adjustment approval by another user · batch/ledger reconciliation · DB rejects negative stock & audit edits ·
unauthenticated/CSRF rejection · cashier cannot create medicines/change prices · payroll access restricted · salary
redaction · no self-granting of permissions / no escalation · validation errors · cash closing discrepancy & review ·
expense approval & payment · payroll formula & workflow · attendance computation & duplicates · shift conflicts ·
financial calculations (net sales, COGS, gross profit) · auto-absence · i18n completeness (AR/EN parity, all used keys, all enums).

## Database migrations
| Migration | Content |
|---|---|
| `20261201013509_init` | Full schema (≈55 tables, enums, FKs, indexes) |
| `20261201013600_integrity_guards` | CHECK constraints, one-open-session index, pg_trgm search indexes, append-only triggers |
| `…_receipt_payment_method` | Payment method on goods receipts |

## Integration status
Sales → batches/movements → inventory → reports ✔ · Receipts → batches, PO progress, price history, supplier ledger, cash ✔ ·
Returns → stock (eligible only), cash, sale status ✔ · Expenses/payroll/supplier payments → cash drawer ✔ · Approvals →
notifications ✔ · Every sensitive operation → audit log ✔ · Settings → enforced in services ✔.

## Known limitations / not implemented (honest list)
- **MFA**: schema fields exist (`mfaEnabled`, `mfaSecret`); TOTP enrolment/verification is not implemented.
- **Email / SMS / WhatsApp**: integration points exist (`src/server/services/channels.ts`); no email client is bundled and no provider has been tested. Password-reset requests fall back to notifying administrators in-app.
- **PDF**: produced via print-optimised pages and the browser's "Save as PDF", not server-side PDF files.
- **Receipt printers**: browser printing to thermal printers (page size set per 58/80 mm); no raw ESC/POS driver.
- **Rate limiting** is in-memory per process (DB-backed lockout is global); use a shared store if running multiple instances.
- **Branch-specific settings** are not implemented (settings are global); employees, suppliers and payroll are organisation-wide.
- **Inventory valuation** uses actual batch cost (specific identification) only.
- **Backup schedule** in settings understands the daily `m h * * *` form; other cron expressions need a system cron.
- **Controlled medicines**: flagged and require a prescription reference at POS; jurisdiction-specific registers/reports must be reviewed against local regulation.
- **UI tests**: one end-to-end browser flow (POS); other screens are verified by an automated render sweep and manual review, not scripted tests.

## Bugs
None open. Fixed during development: report date-range on DATE columns, `make_interval` cast in supplier reminders, filter select width, stat value truncation on mobile.
