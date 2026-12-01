import { prisma } from "@/lib/db";
import { z } from "zod";

export const settingsSchema = z.object({
  general: z.object({
    pharmacyName: z.string().min(1).max(120),
    pharmacyNameAr: z.string().max(120).default(""),
    address: z.string().max(300).default(""),
    phone: z.string().max(40).default(""),
    email: z.string().max(120).default(""),
    taxNumber: z.string().max(60).default(""),
    logoUrl: z.string().max(500).default(""),
    currency: z.string().default("EGP"),
    defaultLanguage: z.enum(["ar", "en"]).default("ar"),
    timezone: z.string().default("Africa/Cairo"),
    dateFormat: z.enum(["dd/MM/yyyy", "yyyy-MM-dd", "MM/dd/yyyy"]).default("dd/MM/yyyy"),
    multiBranch: z.boolean().default(false),
    customersEnabled: z.boolean().default(true),
  }),
  pos: z.object({
    invoicePrefix: z.string().max(10).default("INV"),
    receiptFooter: z.string().max(300).default(""),
    receiptWidthMm: z.union([z.literal(58), z.literal(80)]).default(80),
    paymentMethods: z.array(z.enum(["CASH", "CARD", "WALLET", "BANK_TRANSFER", "OTHER"])).min(1),
    requireDiscountReason: z.boolean().default(true),
    requireOpenCashSession: z.boolean().default(true),
    returnWindowDays: z.number().int().min(0).max(365).default(14),
    returnsRequireApproval: z.boolean().default(false),
    allowReturnOfOpened: z.boolean().default(false),
    barcodeAutoAdd: z.boolean().default(true),
  }),
  inventory: z.object({
    defaultLowStock: z.number().int().min(0).default(10),
    expiryWarningDays: z.array(z.number().int().positive()).default([7, 30, 60, 90, 180]),
    nearExpiryAlertDays: z.number().int().positive().default(90),
    blockSaleDaysBeforeExpiry: z.number().int().min(0).default(0),
    adjustmentApprovalThresholdQty: z.number().int().min(0).default(0), // 0 = every decrease needs approval
    increaseRequiresApproval: z.boolean().default(true),
    valuation: z.enum(["BATCH_COST"]).default("BATCH_COST"),
  }),
  employees: z.object({
    graceMinutes: z.number().int().min(0).default(10),
    absenceAfterMinutes: z.number().int().min(0).default(240),
    lateDeductionEnabled: z.boolean().default(false), // never applied unless explicitly enabled AND approved
    lateDeductionPerMinute: z.number().min(0).default(0),
    payrollRequiresApproval: z.boolean().default(true),
    poApprovalThreshold: z.number().min(0).default(0), // PO totals above this need approval (0 = always)
    expenseApprovalThreshold: z.number().min(0).default(0),
  }),
  security: z.object({
    passwordMinLength: z.number().int().min(8).max(64).default(8),
    maxFailedLogins: z.number().int().min(3).max(20).default(5),
    lockoutMinutes: z.number().int().min(1).max(1440).default(15),
    sessionHours: z.number().int().min(1).max(72).default(12),
    idleMinutes: z.number().int().min(5).max(1440).default(120),
  }),
  notifications: z.object({
    lowStock: z.boolean().default(true),
    expiry: z.boolean().default(true),
    approvals: z.boolean().default(true),
    cashDiscrepancy: z.boolean().default(true),
    cashDiscrepancyThreshold: z.number().min(0).default(1),
    supplierPaymentReminderDays: z.number().int().min(0).default(3),
    email: z.boolean().default(false),
    sms: z.boolean().default(false),
    whatsapp: z.boolean().default(false),
  }),
  backup: z.object({
    enabled: z.boolean().default(true),
    cron: z.string().default("0 2 * * *"),
    retentionDays: z.number().int().min(1).max(3650).default(30),
  }),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  general: {
    pharmacyName: "PHARMA OS Pharmacy",
    pharmacyNameAr: "صيدلية فارما",
    address: "",
    phone: "",
    email: "",
    taxNumber: "",
    logoUrl: "",
    currency: "EGP",
    defaultLanguage: "ar",
    timezone: "Africa/Cairo",
    dateFormat: "dd/MM/yyyy",
    multiBranch: false,
    customersEnabled: true,
  },
  pos: {
    invoicePrefix: "INV",
    receiptFooter: "",
    receiptWidthMm: 80,
    paymentMethods: ["CASH", "CARD", "WALLET"],
    requireDiscountReason: true,
    requireOpenCashSession: true,
    returnWindowDays: 14,
    returnsRequireApproval: false,
    allowReturnOfOpened: false,
    barcodeAutoAdd: true,
  },
  inventory: {
    defaultLowStock: 10,
    expiryWarningDays: [7, 30, 60, 90, 180],
    nearExpiryAlertDays: 90,
    blockSaleDaysBeforeExpiry: 0,
    adjustmentApprovalThresholdQty: 0,
    increaseRequiresApproval: true,
    valuation: "BATCH_COST",
  },
  employees: {
    graceMinutes: 10,
    absenceAfterMinutes: 240,
    lateDeductionEnabled: false,
    lateDeductionPerMinute: 0,
    payrollRequiresApproval: true,
    poApprovalThreshold: 0,
    expenseApprovalThreshold: 0,
  },
  security: { passwordMinLength: 8, maxFailedLogins: 5, lockoutMinutes: 15, sessionHours: 12, idleMinutes: 120 },
  notifications: {
    lowStock: true,
    expiry: true,
    approvals: true,
    cashDiscrepancy: true,
    cashDiscrepancyThreshold: 1,
    supplierPaymentReminderDays: 3,
    email: false,
    sms: false,
    whatsapp: false,
  },
  backup: { enabled: true, cron: "0 2 * * *", retentionDays: 30 },
};

let cache: { at: number; value: Settings } | null = null;

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  const rows = await prisma.setting.findMany();
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in merged) merged[r.key] = { ...(merged[r.key] as object), ...(r.value as object) };
  }
  const value = settingsSchema.parse(merged);
  cache = { at: Date.now(), value };
  return value;
}

export function invalidateSettingsCache() {
  cache = null;
}
