import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import { flatDictionaries } from "@/i18n";
import { PERMISSION_CATALOG } from "@/lib/permissions";
import { REPORTS } from "@/server/services/reports";
import { DEFAULT_SETTINGS } from "@/server/settings";
import { NAV } from "@/lib/nav";
import { BatchStatus, MovementType, AdjustmentType, ItemCondition, CashTxnType, SupplierTxnType, PayrollAdjustmentType, PaymentMethod, SaleStatus, POStatus, PayrollStatus, ExpenseStatus, AttendanceStatus, EmploymentStatus, CashSessionStatus, TransferStatus, NotificationPriority } from "@prisma/client";

const en = flatDictionaries.en;
const ar = flatDictionaries.ar;

describe("Localization", () => {
  it("Arabic and English dictionaries have identical keys", () => {
    const onlyEn = Object.keys(en).filter((k) => !(k in ar));
    const onlyAr = Object.keys(ar).filter((k) => !(k in en));
    expect(onlyEn).toEqual([]);
    expect(onlyAr).toEqual([]);
  });

  it("every literal key used in the source exists", () => {
    const used: string[] = JSON.parse(execSync("node scripts/i18n-keys.mjs").toString()).filter((k: string) => !k.startsWith("auditprefix."));
    const missing = used.filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });

  it("every dynamic key family is complete", () => {
    const need: string[] = [];
    const statuses = [BatchStatus, SaleStatus, POStatus, PayrollStatus, ExpenseStatus, AttendanceStatus, EmploymentStatus, CashSessionStatus, TransferStatus, NotificationPriority, PaymentMethod].flatMap((e) => Object.values(e));
    need.push(...statuses.map((s) => `status.${s}`), "status.PENDING", "status.APPLIED", "status.CONFIRMED", "status.SUCCESS", "status.FAILED", "status.RUNNING", "status.INACTIVE", "status.LOCKED", "status.ARCHIVED", "status.SCHEDULED");
    need.push(...Object.values(MovementType).map((s) => `movement.${s}`), ...Object.values(AdjustmentType).map((s) => `adjtype.${s}`), ...Object.values(ItemCondition).map((s) => `condition.${s}`));
    need.push(...Object.values(CashTxnType).map((s) => `cashtxn.${s}`), ...Object.values(SupplierTxnType).map((s) => `suppliertxn.${s}`), ...Object.values(PayrollAdjustmentType).map((s) => `payadj.${s}`));
    for (const [m, actions] of Object.entries(PERMISSION_CATALOG)) { need.push(`permmod.${m}`); actions.forEach((a) => need.push(`permact.${a}`)); }
    for (const [k, r] of Object.entries(REPORTS)) { need.push(`report.${k}`, `reportdesc.${k}`, `reportgroup.${r.group}`); r.columns.forEach((c) => need.push(c.label)); }
    for (const [section, values] of Object.entries(DEFAULT_SETTINGS)) {
      if (section === "backup") continue;
      need.push(`settings.tab_${section}`);
      if (["general", "pos", "inventory", "employees", "security", "notifications"].includes(section)) { need.push(`settings.desc_${section}`); Object.keys(values).filter((k) => k !== "valuation").forEach((k) => need.push(`setting.${section}.${k}`)); }
    }
    NAV.forEach((g) => { need.push(`navgroup.${g.key}`); g.items.forEach((i) => need.push(`nav.${i.key}`)); });
    ["today", "yesterday", "7d", "30d", "this_month", "last_month", "90d", "this_year", "custom"].forEach((r) => need.push(`range.${r}`));
    ["submit", "approve", "reject", "send", "cancel"].forEach((a) => need.push(`po.action_${a}`));
    ["submit", "approve", "reject", "pay", "cancel"].forEach((a) => need.push(`payroll.action_${a}`));
    ["submit", "approve", "reject", "pay"].forEach((a) => need.push(`expenses.action_${a}`));
    ["approve", "dispatch", "receive", "cancel"].forEach((a) => need.push(`transfers.action_${a}`));
    ["adjustments", "purchaseOrders", "expenses", "payroll", "attendance", "cash"].forEach((a) => need.push(`dashboard.pending_${a}`));
    for (let d = 0; d < 7; d++) need.push(`weekday.${d}`);
    ["MONTHLY", "WEEKLY", "DAILY"].forEach((p) => need.push(`period.${p}`));
    ["LOW_STOCK", "OUT_OF_STOCK", "EXPIRY", "APPROVAL", "CASH", "ATTENDANCE", "SHIFT", "PURCHASE", "SUPPLIER", "SYSTEM"].forEach((c) => need.push(`notifcat.${c}`));
    ["all", "low", "out", "blocked"].forEach((f) => need.push(`inventory.filter_${f}`));
    ["MANUAL", "RECEIPT", "IMPORT"].forEach((s) => need.push(`medicines.source_${s}`));
    ["MANUAL", "SCHEDULED"].forEach((s) => need.push(`backups.trigger_${s}`));
    ["checkIn", "checkOut", "breakMinutes", "status"].forEach((s) => need.push(`attendance.f_${s}`));
    ["users", "roles", "branches", "backups"].forEach((s) => need.push(`settings.tab_${s}`));
    // Audit actions created dynamically from prefixes.
    ["CASH_DEPOSIT", "CASH_WITHDRAWAL", "EXPENSE_SUBMIT", "EXPENSE_APPROVE", "EXPENSE_REJECT", "EXPENSE_PAY", "PAYROLL_SUBMIT", "PAYROLL_APPROVE", "PAYROLL_REJECT", "PAYROLL_PAY", "PAYROLL_CANCEL", "PO_SUBMIT", "PO_APPROVE", "PO_REJECT", "PO_SEND", "PO_CANCEL", "TRANSFER_APPROVE", "TRANSFER_DISPATCH", "TRANSFER_RECEIVE", "TRANSFER_CANCEL", "STOCK_ADJUST_APPLY", "STOCK_ADJUST_REQUEST", "STOCK_ADJUST_APPROVE", "STOCK_ADJUST_REJECT", "ACCOUNT_LOCKED", "MEDICINE_UPDATE", "PRICE_CHANGE", "MEDICINE_ARCHIVE", "MEDICINE_RESTORE", "SUPPLIER_ARCHIVE", "SUPPLIER_RESTORE", "EMPLOYEE_UPDATE", "EMPLOYEE_SALARY_CHANGE", "ATTENDANCE_CORRECTION_APPROVE", "ATTENDANCE_CORRECTION_REJECT", "SHIFT_SWAP_APPROVE", "SHIFT_SWAP_REJECT", "BATCH_STATUS_CHANGE", "BATCH_UPDATE", "USER_UPDATE", "USER_ROLE_CHANGE", "RECEIPT_CANCEL"].forEach((a) => need.push(`audit.${a}`));
    const missing = [...new Set(need)].filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });

  it("no Arabic value is left untranslated in English", () => {
    const same = Object.keys(en).filter((k) => en[k] === ar[k] && /[a-z]{4,}/i.test(en[k]) && !/^(PDF|CSV|Excel|SKU|IP|English|العربية)/.test(en[k]) && !k.startsWith("settingopt.") && !k.startsWith("period.null"));
    expect(same).toEqual([]);
  });
});
