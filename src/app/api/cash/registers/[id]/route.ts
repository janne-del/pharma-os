import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";

export const PATCH = api({ perm: "cash.manage", schema: z.object({ name: z.string().trim().min(1).max(60), isActive: z.boolean() }) }, async (ctx) => {
  const r = await prisma.cashRegister.update({ where: { id: ctx.params.id }, data: ctx.body });
  await audit({ userId: ctx.user.id, action: "REGISTER_UPDATE", entityType: "CashRegister", entityId: r.id, after: ctx.body });
  return r;
});
