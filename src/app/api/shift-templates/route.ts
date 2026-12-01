import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { shiftTemplateSchema as tplSchema } from "@/server/schemas";

export const GET = api({ perm: "shifts.view" }, async () => prisma.shiftTemplate.findMany({ orderBy: { startTime: "asc" } }));
export const POST = api({ perm: "shifts.manage", schema: tplSchema }, async (ctx) => {
  const t = await prisma.shiftTemplate.create({ data: ctx.body });
  await audit({ userId: ctx.user.id, action: "SHIFT_TEMPLATE_CREATE", entityType: "ShiftTemplate", entityId: t.id, after: ctx.body });
  return t;
});
