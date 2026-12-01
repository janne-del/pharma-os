import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ok, fail, clientIp, handleError } from "@/server/http";
import { sha256, hashPassword, validatePasswordPolicy, rateLimit } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { audit } from "@/server/audit";

export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    if (!rateLimit(`reset:${ip}`, 10, 15 * 60_000)) return fail(429, "rate_limited");
    const { token, password } = z.object({ token: z.string().min(10), password: z.string().min(1).max(200) }).parse(await req.json());
    const rec = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!rec || rec.usedAt || rec.expiresAt < new Date()) return fail(400, "reset_token_invalid");
    const s = await getSettings();
    const err = validatePasswordPolicy(password, s.security.passwordMinLength);
    if (err) return fail(422, err, { min: s.security.passwordMinLength });
    await prisma.$transaction([
      prisma.user.update({ where: { id: rec.userId }, data: { passwordHash: await hashPassword(password), failedLoginCount: 0, lockedUntil: null, mustChangePassword: false, passwordChangedAt: new Date() } }),
      prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
      prisma.session.deleteMany({ where: { userId: rec.userId } }),
    ]);
    await audit({ userId: rec.userId, action: "PASSWORD_RESET", entityType: "User", entityId: rec.userId, ip });
    return ok({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
