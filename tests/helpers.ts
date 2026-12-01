import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, loadAuthUser, createSession, type AuthUser } from "@/server/auth";
import { createReceipt, confirmReceipt } from "@/server/services/purchasing";
import { openSession } from "@/server/services/cash";
import { invalidateSettingsCache } from "@/server/settings";

export const uid = () => crypto.randomBytes(4).toString("hex");
export const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export async function branchId() {
  return (await prisma.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } })).id;
}

export async function makeUser(roleKey: string, opts: { password?: string; employee?: boolean } = {}): Promise<AuthUser> {
  const role = await prisma.role.findUniqueOrThrow({ where: { key: roleKey } });
  const username = `${roleKey}_${uid()}`;
  let employeeId: string | undefined;
  if (opts.employee) {
    employeeId = (await prisma.employee.create({ data: { code: `T-${uid()}`, fullName: `Test ${username}`, jobTitle: roleKey, hireDate: new Date("2024-01-01T00:00:00.000Z"), baseSalary: 10000 } })).id;
  }
  const u = await prisma.user.create({ data: { username, displayName: username, passwordHash: await hashPassword(opts.password ?? "Passw0rd1"), roleId: role.id, employeeId } });
  return (await loadAuthUser(u.id))!;
}

export async function makeMedicine(over: Partial<{ sellingPrice: number; purchasePrice: number; requiresPrescription: boolean }> = {}) {
  const cat = await prisma.medicineCategory.findFirstOrThrow();
  return prisma.medicine.create({ data: { sku: `T-${uid()}`, name: `Test Med ${uid()}`, categoryId: cat.id, sellingPrice: over.sellingPrice ?? 10, purchasePrice: over.purchasePrice ?? 6, requiresPrescription: over.requiresPrescription ?? false } });
}

export async function makeSupplier() {
  return prisma.supplier.create({ data: { code: `S-${uid()}`, name: `Supplier ${uid()}` } });
}

/** Receives stock through the real purchasing workflow. */
export async function stock(medicineId: string, batches: { qty: number; expiry: string; cost?: number; batch?: string }[], by: AuthUser) {
  const sup = await makeSupplier();
  const r = await createReceipt({ supplierId: sup.id, paidAmount: 0, paymentMethod: "CASH", items: batches.map((b) => ({ medicineId, batchNumber: b.batch ?? `B-${uid()}`, expiryDate: b.expiry, quantity: b.qty, damagedQuantity: 0, unitCost: b.cost ?? 6 })) }, by, await branchId());
  await confirmReceipt(r.id, by);
  return { receipt: r, supplier: sup };
}

export async function openCash(user: AuthUser, opening = 100) {
  const reg = await prisma.cashRegister.create({ data: { name: `Reg ${uid()}`, branchId: await branchId() } });
  return openSession(reg.id, opening, user);
}

export async function setSetting(section: string, value: Record<string, unknown>) {
  const cur = await prisma.setting.findUnique({ where: { key: section } });
  await prisma.setting.upsert({ where: { key: section }, create: { key: section, value: value as never }, update: { value: { ...((cur?.value as object) ?? {}), ...value } as never } });
  invalidateSettingsCache();
}

/** Builds an authenticated NextRequest for route-handler tests. */
export async function authedRequest(user: AuthUser | null, method: string, url: string, body?: unknown, opts: { csrf?: boolean } = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (user) {
    const s = await createSession(user.id);
    headers.set("cookie", `pos_session=${s.token}`);
    if (opts.csrf !== false) headers.set("x-csrf-token", s.csrf);
  }
  return new NextRequest(new URL(url, "http://localhost:3000"), { method, headers, body: body ? JSON.stringify(body) : undefined });
}

export async function call(handler: (req: NextRequest, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>, req: NextRequest, params: Record<string, string> = {}) {
  const res = await handler(req, { params: Promise.resolve(params) });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}
