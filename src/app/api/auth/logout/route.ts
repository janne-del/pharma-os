import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { clearSessionCookies } from "@/server/auth";
import { audit } from "@/server/audit";

export const POST = api({}, async (ctx) => {
  await prisma.session.delete({ where: { id: ctx.sessionId } }).catch(() => {});
  await clearSessionCookies();
  await audit({ userId: ctx.user.id, action: "LOGOUT", entityType: "User", entityId: ctx.user.id, ip: ctx.ip });
  return { ok: true };
});
