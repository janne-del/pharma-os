import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { shiftTemplateSchema } from "@/server/schemas";

export const PATCH = api({ perm: "shifts.manage", schema: shiftTemplateSchema }, async (ctx) => {
  const t = await prisma.shiftTemplate.update({ where: { id: ctx.params.id }, data: ctx.body });
  await audit({ userId: ctx.user.id, action: "SHIFT_TEMPLATE_UPDATE", entityType: "ShiftTemplate", entityId: t.id, after: ctx.body });
  return t;
});
