import { z } from "zod";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";

export const PATCH = api({ perm: "medicines.edit", schema: z.object({ name: z.string().trim().min(1).max(80), nameAr: z.string().trim().min(1).max(80), isActive: z.boolean().default(true) }) }, async (ctx) => {
  const c = await prisma.medicineCategory.update({ where: { id: ctx.params.id }, data: ctx.body });
  await audit({ userId: ctx.user.id, action: "CATEGORY_UPDATE", entityType: "MedicineCategory", entityId: c.id, after: ctx.body });
  return c;
});
