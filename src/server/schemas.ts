import { z } from "zod";

const optStr = (max = 200) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

export const medicineSchema = z.object({
  sku: z.string().trim().min(1).max(40),
  barcode: optStr(64),
  name: z.string().trim().min(1).max(200),
  nameAr: optStr(),
  brandName: optStr(),
  genericName: optStr(),
  categoryId: z.string().min(1),
  manufacturerId: optStr(64),
  strength: optStr(60),
  dosageForm: optStr(60),
  packageDescription: optStr(200),
  unit: z.string().trim().min(1).max(30).default("box"),
  purchasePrice: z.coerce.number().min(0).max(1e8),
  sellingPrice: z.coerce.number().min(0).max(1e8),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  minStock: z.coerce.number().int().min(0).max(1e7).default(0),
  maxStock: z.coerce.number().int().min(0).max(1e7).nullish(),
  reorderLevel: z.coerce.number().int().min(0).max(1e7).default(0),
  storageNotes: optStr(500),
  requiresPrescription: z.boolean().default(false),
  isControlled: z.boolean().default(false),
  imageUrl: optStr(500),
  priceChangeReason: optStr(300),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(1).max(200),
  companyName: optStr(),
  contactPerson: optStr(),
  phone: optStr(40),
  email: z.string().trim().email().max(120).nullish().or(z.literal("").transform(() => null)),
  address: optStr(300),
  notes: optStr(1000),
  paymentTermsDays: z.coerce.number().int().min(0).max(365).default(30),
});

export const employeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: optStr(40),
  email: z.string().trim().email().max(120).nullish().or(z.literal("").transform(() => null)),
  address: optStr(300),
  jobTitle: z.string().trim().min(1).max(80),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"]).default("ACTIVE"),
  baseSalary: z.coerce.number().min(0).max(1e8).optional(),
  salaryPeriod: z.enum(["MONTHLY", "WEEKLY", "DAILY"]).optional(),
  emergencyContact: optStr(200),
  notes: optStr(2000),
  branchId: optStr(64),
  defaultShiftId: optStr(64),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: optStr(40),
  email: z.string().trim().email().max(120).nullish().or(z.literal("").transform(() => null)),
  notes: optStr(500),
});

export const shiftTemplateSchema = z.object({ name: z.string().trim().min(1).max(60), nameAr: z.string().trim().max(60).nullish(), startTime: z.string().regex(/^\d{2}:\d{2}$/), endTime: z.string().regex(/^\d{2}:\d{2}$/), breakMinutes: z.number().int().min(0).max(240).default(0), minStaff: z.number().int().min(0).max(50).default(1), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#047857"), isActive: z.boolean().default(true) });
