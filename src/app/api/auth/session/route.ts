import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { getSettings } from "@/server/settings";

export const GET = api({}, async (ctx) => {
  const s = await getSettings();
  const branches = await prisma.branch.findMany({ where: { isActive: true, ...(ctx.user.allBranches ? {} : { id: { in: ctx.user.branchIds.length ? ctx.user.branchIds : [ctx.branchId] } }) }, select: { id: true, name: true, nameAr: true, code: true } });
  return { user: ctx.user, branchId: ctx.branchId, branches, multiBranch: s.general.multiBranch, pharmacy: { name: s.general.pharmacyName, nameAr: s.general.pharmacyNameAr } };
});
