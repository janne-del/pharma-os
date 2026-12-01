import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "@/lib/db";
import { authedRequest, call, makeMedicine, makeUser, uid } from "./helpers";
import * as medicines from "@/app/api/medicines/route";
import * as medicineById from "@/app/api/medicines/[id]/route";
import * as payroll from "@/app/api/payroll/route";
import * as roleById from "@/app/api/roles/[id]/route";
import * as userById from "@/app/api/users/[id]/route";
import * as employees from "@/app/api/employees/route";
import * as adjustments from "@/app/api/adjustments/route";
import * as audit from "@/app/api/audit/route";
import type { AuthUser } from "@/server/auth";
import { verifyPassword, validatePasswordPolicy } from "@/server/auth";

let cashier: AuthUser, manager: AuthUser, accountant: AuthUser, admin: AuthUser;
beforeAll(async () => {
  cashier = await makeUser("cashier");
  manager = await makeUser("manager");
  accountant = await makeUser("accountant");
  admin = await makeUser("admin");
});

describe("Authentication & CSRF", () => {
  it("rejects unauthenticated API calls", async () => {
    const r = await call(medicines.GET, await authedRequest(null, "GET", "/api/medicines"));
    expect(r.status).toBe(401);
  });
  it("rejects mutations without the CSRF header", async () => {
    const r = await call(medicines.POST, await authedRequest(manager, "POST", "/api/medicines", { sku: "x" }, { csrf: false }));
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe("csrf");
  });
  it("hashes passwords and enforces password policy", async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: cashier.id } });
    expect(u.passwordHash).not.toContain("Passw0rd1");
    expect(await verifyPassword("Passw0rd1", u.passwordHash)).toBe(true);
    expect(validatePasswordPolicy("short1", 8)).toBe("password_too_short");
    expect(validatePasswordPolicy("longpassword", 8)).toBe("password_needs_letters_digits");
    expect(validatePasswordPolicy("longpass1", 8)).toBeNull();
  });
});

describe("Server-side permission enforcement", () => {
  it("a cashier cannot create medicines or change prices", async () => {
    const cat = await prisma.medicineCategory.findFirstOrThrow();
    const body = { sku: `API-${uid()}`, name: `Api Med ${uid()}`, categoryId: cat.id, purchasePrice: 5, sellingPrice: 9, unit: "box" };
    const denied = await call(medicines.POST, await authedRequest(cashier, "POST", "/api/medicines", body));
    expect(denied.status).toBe(403);
    const created = await call(medicines.POST, await authedRequest(manager, "POST", "/api/medicines", body));
    expect(created.status).toBe(200);
    const m = await makeMedicine({ sellingPrice: 10 });
    const patch = { sku: m.sku, name: m.name, categoryId: m.categoryId, purchasePrice: 6, sellingPrice: 1, unit: "box", priceChangeReason: "x" };
    expect((await call(medicineById.PATCH, await authedRequest(cashier, "PATCH", `/api/medicines/${m.id}`, patch), { id: m.id })).status).toBe(403);
    // Inventory manager may edit medicines but price change requires medicines.price; manager has it.
    const noReason = await call(medicineById.PATCH, await authedRequest(manager, "PATCH", `/api/medicines/${m.id}`, { ...patch, priceChangeReason: "" }), { id: m.id });
    expect(noReason.json.error.code).toBe("price_reason_required");
    const ok = await call(medicineById.PATCH, await authedRequest(manager, "PATCH", `/api/medicines/${m.id}`, { ...patch, sellingPrice: 12 }), { id: m.id });
    expect(ok.status).toBe(200);
    expect(await prisma.medicinePriceHistory.count({ where: { medicineId: m.id, source: "MANUAL" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: m.id, action: "PRICE_CHANGE" } })).toBe(1);
  });

  it("an employee without payroll permission cannot access payroll", async () => {
    expect((await call(payroll.GET, await authedRequest(cashier, "GET", "/api/payroll"))).status).toBe(403);
    expect((await call(payroll.GET, await authedRequest(manager, "GET", "/api/payroll"))).status).toBe(200);
    expect((await call(payroll.GET, await authedRequest(accountant, "GET", "/api/payroll"))).status).toBe(200);
  });

  it("salary data is redacted without employees.salary_view", async () => {
    const r = await call(employees.GET, await authedRequest(manager, "GET", "/api/employees"));
    expect(r.status).toBe(200);
    for (const e of r.json.data.rows) expect(e.baseSalary).toBeNull();
    const a = await call(employees.GET, await authedRequest(accountant, "GET", "/api/employees"));
    expect(a.json.data.rows.some((e: { baseSalary: unknown }) => e.baseSalary !== null)).toBe(true);
  });

  it("users cannot grant themselves permissions (role or user overrides)", async () => {
    const r1 = await call(roleById.PUT, await authedRequest(admin, "PUT", `/api/roles/${admin.roleId}`, { name: "x", nameAr: "x", maxDiscountPercent: 100, permissions: [] }), { id: admin.roleId });
    expect(r1.status).toBe(403);
    const r2 = await call(userById.PUT, await authedRequest(admin, "PUT", `/api/users/${admin.id}/`, { overrides: [{ permissionKey: "payroll.approve", granted: true }] }), { id: admin.id });
    expect(r2.json.error.code).toBe("cannot_modify_self");
    const ownerRole = await prisma.role.findUniqueOrThrow({ where: { key: "owner" } });
    const r3 = await call(roleById.PUT, await authedRequest(admin, "PUT", `/api/roles/${ownerRole.id}`, { name: "x", nameAr: "x", maxDiscountPercent: 100, permissions: [] }), { id: ownerRole.id });
    expect(r3.json.error.code).toBe("owner_role_locked");
  });

  it("a manager cannot escalate a cashier beyond their own permissions", async () => {
    const mgrUser = await makeUser("manager");
    await prisma.rolePermission.createMany({ data: [{ roleId: mgrUser.roleId, permissionKey: "roles.manage" }], skipDuplicates: true });
    const fresh = (await import("@/server/auth")).loadAuthUser;
    const m = (await fresh(mgrUser.id))!;
    const r = await call(userById.PUT, await authedRequest(m, "PUT", `/api/users/${cashier.id}`, { overrides: [{ permissionKey: "payroll.approve", granted: true }] }), { id: cashier.id });
    expect(r.json.error.code).toBe("cannot_grant_unheld");
    await prisma.rolePermission.deleteMany({ where: { roleId: mgrUser.roleId, permissionKey: "roles.manage" } });
  });

  it("users with view-only access cannot approve adjustments or read audit logs", async () => {
    expect((await call(adjustments.GET, await authedRequest(cashier, "GET", "/api/adjustments"))).status).toBe(403);
    expect((await call(audit.GET, await authedRequest(cashier, "GET", "/api/audit"))).status).toBe(403);
    expect((await call(audit.GET, await authedRequest(manager, "GET", "/api/audit"))).status).toBe(200);
  });

  it("validation errors return 422 with field details", async () => {
    const r = await call(medicines.POST, await authedRequest(manager, "POST", "/api/medicines", { sku: "", sellingPrice: -1 }));
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe("validation");
    expect(r.json.error.fields.length).toBeGreaterThan(0);
  });
});
