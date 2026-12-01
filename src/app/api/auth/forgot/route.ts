import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ok, fail, clientIp, handleError } from "@/server/http";
import { randomToken, sha256, rateLimit } from "@/server/auth";
import { audit } from "@/server/audit";
import { notifyPermission } from "@/server/services/notifications";
import { sendEmail } from "@/server/services/channels";

/**
 * Password reset request. Always responds the same way (no account enumeration).
 * If email delivery is configured the link is emailed; otherwise administrators are notified
 * in-app to reset the password from Users management.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = clientIp(req);
    if (!rateLimit(`forgot:${ip}`, 5, 15 * 60_000)) return fail(429, "rate_limited");
    const { identifier } = z.object({ identifier: z.string().min(1).max(120) }).parse(await req.json());
    const id = identifier.trim().toLowerCase();
    const user = await prisma.user.findFirst({ where: { OR: [{ username: id }, { email: id }], status: "ACTIVE" } });
    if (user) {
      const token = randomToken();
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000) } });
      const link = `${process.env.APP_URL ?? ""}/reset-password?token=${token}`;
      const sent = user.email ? await sendEmail(user.email, "PHARMA OS password reset", `Reset your password: ${link}\nThis link expires in 30 minutes.`) : false;
      if (!sent) {
        await notifyPermission(prisma, "users.manage", { category: "SYSTEM", titleKey: "notif.password_reset_request", params: { username: user.username }, link: `/settings/users`, priority: "HIGH", dedupeKey: `PWRESET:${user.id}:${new Date().toISOString().slice(0, 13)}` });
      }
      await audit({ userId: user.id, action: "PASSWORD_RESET_REQUEST", entityType: "User", entityId: user.id, ip, metadata: { emailed: sent } });
    }
    return ok({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
