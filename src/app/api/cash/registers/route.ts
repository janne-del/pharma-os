import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";

export const GET = api({ perm: "cash.view" }, async (ctx) => prisma.cashRegister.findMany({ where: { branchId: ctx.branchId }, orderBy: { name: "asc" }, include: { sessions: { where: { status: "OPEN" }, select: { id: true, number: true, openedById: true, openedAt: true } } } }));
export const POST = api({ perm: "cash.manage", schema: z.object({ name: z.string().trim().min(1).max(60) }) }, async (ctx) => {
  const r = await prisma.cashRegister.create({ data: { name: ctx.body.name, branchId: ctx.branchId } });
  await audit({ userId: ctx.user.id, action: "REGISTER_CREATE", entityType: "CashRegister", entityId: r.id, after: ctx.body });
  return r;
});
