import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { getSettings } from "./settings";

export const SESSION_COOKIE = "pos_session";
export const CSRF_COOKIE = "pos_csrf";

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}
export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export function validatePasswordPolicy(pw: string, minLength: number): string | null {
  if (pw.length < minLength) return "password_too_short";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "password_needs_letters_digits";
  return null;
}

export type AuthUser = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  roleId: string;
  roleKey: string;
  roleName: string;
  roleNameAr: string;
  maxDiscountPercent: number;
  employeeId: string | null;
  locale: string;
  mustChangePassword: boolean;
  allBranches: boolean;
  branchIds: string[];
  permissions: string[];
};

/** Effective permissions = role permissions + user grants − user revocations. */
export async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: { include: { permissions: true } },
      permissions: true,
      branches: true,
    },
  });
  if (!u || u.status !== "ACTIVE") return null;
  const perms = new Set(u.role.permissions.map((p) => p.permissionKey));
  for (const up of u.permissions) {
    if (up.granted) perms.add(up.permissionKey);
    else perms.delete(up.permissionKey);
  }
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    roleId: u.roleId,
    roleKey: u.role.key,
    roleName: u.role.name,
    roleNameAr: u.role.nameAr,
    maxDiscountPercent: Number(u.role.maxDiscountPercent),
    employeeId: u.employeeId,
    locale: u.locale,
    mustChangePassword: u.mustChangePassword,
    allBranches: u.allBranches || u.role.key === "owner",
    branchIds: u.branches.map((b) => b.branchId),
    permissions: [...perms].sort(),
  };
}

export async function createSession(userId: string, ip?: string, userAgent?: string) {
  const settings = await getSettings();
  const token = randomToken();
  const csrf = randomToken(18);
  const expiresAt = new Date(Date.now() + settings.security.sessionHours * 3600_000);
  const defaultBranch = await prisma.branch.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  await prisma.session.create({
    data: { tokenHash: sha256(token), userId, csrfToken: csrf, ip, userAgent, expiresAt, branchId: defaultBranch?.id },
  });
  return { token, csrf, expiresAt };
}

export async function setSessionCookies(token: string, csrf: string, expiresAt: Date) {
  const jar = await cookies();
  const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1";
  jar.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", expires: expiresAt });
  // CSRF token is readable by JS and must be echoed in the X-CSRF-Token header (double submit).
  jar.set(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: "lax", secure, path: "/", expires: expiresAt });
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(CSRF_COOKIE);
}

/** Resolve session from a raw token. Applies idle timeout and sliding refresh. */
export async function resolveSession(token: string | undefined) {
  if (!token) return null;
  const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!s) return null;
  const now = Date.now();
  const settings = await getSettings();
  const idleMs = settings.security.idleMinutes * 60_000;
  if (s.expiresAt.getTime() < now || now - s.lastSeenAt.getTime() > idleMs) {
    await prisma.session.delete({ where: { id: s.id } }).catch(() => {});
    return null;
  }
  if (now - s.lastSeenAt.getTime() > 60_000) {
    await prisma.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  const user = await loadAuthUser(s.userId);
  if (!user) return null;
  return { session: s, user };
}

export async function getCurrentUser() {
  const jar = await cookies();
  const res = await resolveSession(jar.get(SESSION_COOKIE)?.value);
  return res;
}

// ─── simple in-memory rate limiter (per process). Login also uses DB-backed lockout. ───
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  b.count++;
  return b.count <= limit;
}
