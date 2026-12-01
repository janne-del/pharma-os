import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";

export const GET = api({}, async () => prisma.medicineCategory.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { medicines: true } } } }));
export const POST = api({ perm: "medicines.edit", schema: z.object({ name: z.string().trim().min(1).max(80), nameAr: z.string().trim().min(1).max(80) }) }, async (ctx) => {
  const c = await prisma.medicineCategory.create({ data: ctx.body });
  await audit({ userId: ctx.user.id, action: "CATEGORY_CREATE", entityType: "MedicineCategory", entityId: c.id, after: ctx.body });
  return c;
});
