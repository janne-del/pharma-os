import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clientIp, fail, ok, handleError } from "@/server/http";
import { createSession, setSessionCookies, verifyPassword, rateLimit, loadAuthUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { audit } from "@/server/audit";

const schema = z.object({ username: z.string().min(1).max(80), password: z.string().min(1).max(200) });

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    const { username: raw, password } = schema.parse(await req.json());
    const username = raw.trim().toLowerCase();
    if (!rateLimit(`login-ip:${ip}`, 30, 15 * 60_000)) return fail(429, "rate_limited");
    const settings = await getSettings();
    const user = await prisma.user.findUnique({ where: { username } });
    const now = new Date();
    if (user?.lockedUntil && user.lockedUntil > now) {
      await prisma.loginAttempt.create({ data: { username, ip, success: false } });
      return fail(423, "account_locked", { minutes: Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60000) });
    }
    const valid = user ? await verifyPassword(password, user.passwordHash) : (await verifyPassword(password, "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv"), false);
    if (!user || !valid || user.status !== "ACTIVE") {
      await prisma.loginAttempt.create({ data: { username, ip, success: false } });
      if (user) {
        const failed = user.failedLoginCount + 1;
        const lock = failed >= settings.security.maxFailedLogins;
        await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + settings.security.lockoutMinutes * 60_000) : null } });
        await audit({ userId: user.id, action: lock ? "ACCOUNT_LOCKED" : "LOGIN_FAILED", entityType: "User", entityId: user.id, ip, metadata: { username } });
      } else {
        await audit({ action: "LOGIN_FAILED", entityType: "User", ip, metadata: { username } });
      }
      return fail(401, user && user.status !== "ACTIVE" && valid ? "account_inactive" : "invalid_credentials");
    }
    await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now } });
    await prisma.loginAttempt.create({ data: { username, ip, success: true } });
    const s = await createSession(user.id, ip ?? undefined, req.headers.get("user-agent")?.slice(0, 300));
    await setSessionCookies(s.token, s.csrf, s.expiresAt);
    await audit({ userId: user.id, action: "LOGIN", entityType: "User", entityId: user.id, ip });
    const au = await loadAuthUser(user.id);
    return ok({ user: au, csrf: s.csrf });
  } catch (e) {
    return handleError(e);
  }
}
