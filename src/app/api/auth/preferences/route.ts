import { z } from "zod";
import { cookies } from "next/headers";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";

export const POST = api({ schema: z.object({ locale: z.enum(["ar", "en"]).optional(), branchId: z.string().optional() }) }, async (ctx) => {
  if (ctx.body.locale) {
    await prisma.user.update({ where: { id: ctx.user.id }, data: { locale: ctx.body.locale } });
    (await cookies()).set("locale", ctx.body.locale, { path: "/", sameSite: "lax", maxAge: 31536000 });
  }
  if (ctx.body.branchId) {
    const b = await prisma.branch.findUnique({ where: { id: ctx.body.branchId } });
    if (!b || !b.isActive) throw new AppError("not_found", 404);
    if (!ctx.user.allBranches && !ctx.user.branchIds.includes(b.id)) throw new AppError("forbidden", 403);
    await prisma.session.update({ where: { id: ctx.sessionId }, data: { branchId: b.id } });
    await audit({ userId: ctx.user.id, action: "BRANCH_SWITCH", entityType: "Branch", entityId: b.id });
  }
  return { ok: true };
});
