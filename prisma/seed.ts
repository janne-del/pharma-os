/**
 * Seed: permissions, default roles, default branch/register, reference data and the owner account.
 * Demo data (SEED_DEMO=1) is clearly labelled "[DEMO]" and created through the real business services
 * (purchase receipts → batches → sales), so stock, ledgers and reports stay consistent.
 */
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PERMISSION_CATALOG, DEFAULT_ROLES } from "../src/lib/permissions";
import { hashPassword, loadAuthUser } from "../src/server/auth";

const prisma = new PrismaClient();

async function base() {
  for (const [module, actions] of Object.entries(PERMISSION_CATALOG)) {
    for (const action of actions) {
      await prisma.permission.upsert({ where: { key: `${module}.${action}` }, create: { key: `${module}.${action}`, module, action }, update: {} });
    }
  }
  for (const r of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({ where: { key: r.key }, create: { key: r.key, name: r.name, nameAr: r.nameAr, isSystem: true, maxDiscountPercent: r.maxDiscountPercent }, update: {} });
    const existing = await prisma.rolePermission.count({ where: { roleId: role.id } });
    if (existing === 0 || r.key === "owner") {
      await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.rolePermission.createMany({ data: r.permissions.map((permissionKey) => ({ roleId: role.id, permissionKey })), skipDuplicates: true });
    }
  }
  const branch = (await prisma.branch.findFirst({ orderBy: { createdAt: "asc" } })) ?? (await prisma.branch.create({ data: { code: "MAIN", name: "Main Branch", nameAr: "الفرع الرئيسي" } }));
  if (!(await prisma.cashRegister.findFirst({ where: { branchId: branch.id } }))) {
    await prisma.cashRegister.createMany({ data: [{ name: "Register 1", branchId: branch.id }, { name: "Register 2", branchId: branch.id }] });
  }
  const cats: [string, string][] = [["Tablets", "أقراص"], ["Capsules", "كبسولات"], ["Syrups", "شراب"], ["Creams", "كريمات"], ["Ointments", "مراهم"], ["Injections", "حقن"], ["Drops", "نقط"], ["Medical supplies", "مستلزمات طبية"], ["Other", "أخرى"]];
  for (const [name, nameAr] of cats) await prisma.medicineCategory.upsert({ where: { name }, create: { name, nameAr }, update: {} });
  const ecats: [string, string, string][] = [["rent", "Rent", "إيجار"], ["electricity", "Electricity", "كهرباء"], ["salaries", "Salaries", "رواتب"], ["maintenance", "Maintenance", "صيانة"], ["supplies", "Supplies", "مستلزمات"], ["transportation", "Transportation", "مواصلات"], ["internet", "Internet", "إنترنت"], ["other", "Other", "أخرى"]];
  for (const [key, name, nameAr] of ecats) await prisma.expenseCategory.upsert({ where: { key }, create: { key, name, nameAr }, update: {} });
  if ((await prisma.shiftTemplate.count()) === 0) {
    await prisma.shiftTemplate.createMany({
      data: [
        { name: "Morning", nameAr: "صباحي", startTime: "08:00", endTime: "16:00", breakMinutes: 30, minStaff: 2, color: "#047857" },
        { name: "Afternoon", nameAr: "مسائي", startTime: "12:00", endTime: "20:00", breakMinutes: 30, minStaff: 1, color: "#0369a1" },
        { name: "Evening", nameAr: "ليلي", startTime: "16:00", endTime: "00:00", breakMinutes: 30, minStaff: 2, color: "#7c3aed" },
        { name: "Night", nameAr: "سهر", startTime: "00:00", endTime: "08:00", breakMinutes: 30, minStaff: 1, color: "#334155" },
      ],
    });
  }
  const ownerRole = await prisma.role.findUniqueOrThrow({ where: { key: "owner" } });
  let password = process.env.SEED_OWNER_PASSWORD;
  const existingOwner = await prisma.user.findUnique({ where: { username: "owner" } });
  if (!existingOwner) {
    const generated = !password;
    password ??= crypto.randomBytes(9).toString("base64url") + "7a";
    await prisma.user.create({ data: { username: "owner", displayName: "Pharmacy Owner", passwordHash: await hashPassword(password), roleId: ownerRole.id, allBranches: true, mustChangePassword: generated, locale: "ar" } });
    console.log(`\n  Owner account created → username: owner   password: ${password}${generated ? "   (generated — change it at first login)" : ""}\n`);
  } else {
    console.log("  Owner account already exists (unchanged).");
  }
  return branch;
}

async function demo(branchId: string) {
  if (await prisma.medicine.findFirst({ where: { sku: "DEMO-0001" } })) return console.log("  Demo data already present.");
  console.log("  Creating [DEMO] sample data …");
  const { createReceipt, confirmReceipt } = await import("../src/server/services/purchasing");
  const { createSale } = await import("../src/server/services/sales");
  const { openSession } = await import("../src/server/services/cash");
  const roles = Object.fromEntries((await prisma.role.findMany()).map((r) => [r.key, r.id]));
  const cats = Object.fromEntries((await prisma.medicineCategory.findMany()).map((c) => [c.name, c.id]));
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? "Demo12345";

  const mfr = await prisma.manufacturer.create({ data: { name: "[DEMO] Nile Pharma", country: "EG" } });
  const meds = [
    ["Panadol Extra", "بنادول اكسترا", "Paracetamol + Caffeine", "500/65 mg", "Tablet", "Tablets", 38, 52, "6221155000011"],
    ["Augmentin", "أوجمنتين", "Amoxicillin + Clavulanate", "1 g", "Tablet", "Tablets", 95, 128, "6221155000028", true],
    ["Brufen", "بروفين", "Ibuprofen", "400 mg", "Tablet", "Tablets", 22, 31, "6221155000035"],
    ["Antinal", "أنتينال", "Nifuroxazide", "200 mg", "Capsule", "Capsules", 18, 26, "6221155000042"],
    ["Omeprazole", "أوميبرازول", "Omeprazole", "20 mg", "Capsule", "Capsules", 30, 45, "6221155000059"],
    ["Cetal Syrup", "سيتال شراب", "Paracetamol", "120 mg/5 ml", "Syrup", "Syrups", 14, 20, "6221155000066"],
    ["Fucidin Cream", "فيوسيدين كريم", "Fusidic acid", "2%", "Cream", "Creams", 33, 47, "6221155000073"],
    ["Voltaren Emulgel", "فولتارين جل", "Diclofenac", "1%", "Gel", "Ointments", 41, 58, "6221155000080"],
    ["Insulin Mixtard", "انسولين ميكستارد", "Human insulin", "100 IU/ml", "Injection", "Injections", 120, 155, "6221155000097", true],
    ["Otrivin Drops", "أوتريفين نقط", "Xylometazoline", "0.05%", "Drops", "Drops", 16, 24, "6221155000103"],
    ["Surgical Masks (50)", "كمامات طبية", null, null, "Box", "Medical supplies", 35, 60, "6221155000110"],
    ["Vitamin C 1000", "فيتامين سي", "Ascorbic acid", "1000 mg", "Effervescent", "Tablets", 28, 40, "6221155000127"],
  ] as const;
  const created = [];
  let i = 1;
  for (const m of meds) {
    created.push(await prisma.medicine.create({
      data: { sku: `DEMO-${String(i++).padStart(4, "0")}`, name: `${m[0]}`, nameAr: m[1], genericName: m[2], strength: m[3], dosageForm: m[4], categoryId: cats[m[5]], manufacturerId: mfr.id, purchasePrice: m[6], sellingPrice: m[7], barcode: m[8], requiresPrescription: m[9] === true, minStock: 10, reorderLevel: 20, packageDescription: "[DEMO] sample product" },
    }));
  }
  const sup1 = await prisma.supplier.create({ data: { code: "SUP-DEMO-1", name: "[DEMO] Ibn Sina Distribution", companyName: "Ibn Sina Pharma", contactPerson: "Ahmed Hassan", phone: "0223456789", paymentTermsDays: 30 } });
  const sup2 = await prisma.supplier.create({ data: { code: "SUP-DEMO-2", name: "[DEMO] United Company", companyName: "UCP", contactPerson: "Mona Adel", phone: "0227654321", paymentTermsDays: 45 } });

  const empData = [
    ["[DEMO] Sara Mahmoud", "Pharmacy Manager", "manager", "sara", 18000],
    ["[DEMO] Omar Khaled", "Pharmacist", "pharmacist", "omar", 12000],
    ["[DEMO] Nour Ali", "Cashier", "cashier", "nour", 7000],
    ["[DEMO] Youssef Samir", "Inventory Manager", "inventory_manager", "youssef", 9500],
    ["[DEMO] Heba Fathy", "Accountant", "accountant", "heba", 11000],
  ] as const;
  const morning = await prisma.shiftTemplate.findFirstOrThrow({ where: { name: "Morning" } });
  const users: Record<string, string> = {};
  let e = 1;
  for (const [name, title, role, username, salary] of empData) {
    const emp = await prisma.employee.create({ data: { code: `EMP-DEMO-${e++}`, fullName: name, jobTitle: title, hireDate: new Date("2024-01-15T00:00:00.000Z"), baseSalary: salary, phone: "01000000000", branchId, defaultShiftId: morning.id } });
    const u = await prisma.user.create({ data: { username, displayName: name, passwordHash: await hashPassword(demoPassword), roleId: roles[role], employeeId: emp.id, locale: "ar" } });
    users[role] = u.id;
  }
  const owner = (await loadAuthUser((await prisma.user.findUniqueOrThrow({ where: { username: "owner" } })).id))!;
  const inv = (await loadAuthUser(users.inventory_manager))!;

  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  // Two receipts → batches with various expiries (incl. one near-expiry batch).
  const r1 = await createReceipt({ supplierId: sup1.id, supplierInvoiceNo: "DEMO-INV-1001", paidAmount: 0, paymentMethod: "BANK_TRANSFER", items: created.slice(0, 6).map((m, k) => ({ medicineId: m.id, batchNumber: `B${1000 + k}`, expiryDate: day(k === 2 ? 25 : 300 + k * 30), quantity: 60, damagedQuantity: 0, unitCost: Number(m.purchasePrice), sellingPrice: null })) }, inv, branchId);
  await confirmReceipt(r1.id, inv);
  const r2 = await createReceipt({ supplierId: sup2.id, supplierInvoiceNo: "DEMO-INV-2001", paidAmount: 0, paymentMethod: "BANK_TRANSFER", items: created.slice(6).map((m, k) => ({ medicineId: m.id, batchNumber: `C${2000 + k}`, expiryDate: day(k === 0 ? 70 : 400 + k * 20), quantity: k === 4 ? 8 : 40, damagedQuantity: 0, unitCost: Number(m.purchasePrice), sellingPrice: null })) }, inv, branchId);
  await confirmReceipt(r2.id, inv);

  const reg = await prisma.cashRegister.findFirstOrThrow({ where: { branchId } });
  const cashier = (await loadAuthUser(users.cashier))!;
  await openSession(reg.id, 500, cashier);
  const sellable = created.filter((m) => !m.requiresPrescription);
  for (let k = 0; k < 18; k++) {
    const a = sellable[k % sellable.length];
    const b = sellable[(k * 3 + 1) % sellable.length];
    const qa = 1 + (k % 3);
    const total = Number(a.sellingPrice) * qa + Number(b.sellingPrice);
    await createSale({ clientRequestId: `demo-sale-${k}-${crypto.randomUUID()}`, items: [{ medicineId: a.id, quantity: qa, discount: 0 }, { medicineId: b.id, quantity: 1, discount: 0 }], payments: k % 4 === 0 ? [{ method: "CARD", amount: total }] : [{ method: "CASH", amount: Math.ceil(total / 10) * 10 }] }, cashier, branchId);
  }
  await prisma.expense.create({ data: { number: "EXP-DEMO-1", branchId, categoryId: (await prisma.expenseCategory.findUniqueOrThrow({ where: { key: "electricity" } })).id, amount: 1450, date: new Date(`${day(-3)}T00:00:00.000Z`), paymentMethod: "BANK_TRANSFER", description: "[DEMO] Electricity bill", status: "PAID", createdById: owner.id, approvedById: owner.id, paidAt: new Date() } });
  console.log(`  [DEMO] users: manager=sara, pharmacist=omar, cashier=nour, inventory=youssef, accountant=heba (password: ${demoPassword})`);
}

async function main() {
  const branch = await base();
  if (process.env.SEED_DEMO === "1") await demo(branch.id);
  console.log("  Seed complete.");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
