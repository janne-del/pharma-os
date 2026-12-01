import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";

export const GET = api({}, async () => prisma.branch.findMany({ orderBy: { createdAt: "asc" } }));
export const POST = api({ perm: "settings.manage", schema: z.object({ code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(80), nameAr: z.string().max(80).nullish(), address: z.string().max(300).nullish(), phone: z.string().max(40).nullish() }) }, async (ctx) => {
  const b = await prisma.branch.create({ data: ctx.body });
  await audit({ userId: ctx.user.id, action: "BRANCH_CREATE", entityType: "Branch", entityId: b.id, after: ctx.body });
  return b;
});
