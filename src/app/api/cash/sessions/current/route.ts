import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { sessionSummary } from "@/server/services/cash";

export const GET = api({ perm: ["cash.view", "sales.create"] }, async (ctx) => {
  const s = await prisma.cashSession.findFirst({ where: { openedById: ctx.user.id, status: "OPEN", register: { branchId: ctx.branchId } } });
  if (!s) return null;
  return sessionSummary(s.id);
});
