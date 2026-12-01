import { Prisma } from "@prisma/client";
import { api } from "@/server/http";
import { prisma } from "@/lib/db";
import { getSettings, settingsSchema, invalidateSettingsCache } from "@/server/settings";
import { AppError } from "@/server/errors";
import { audit, diff } from "@/server/audit";

export const PUT = api({ perm: "settings.manage" }, async (ctx) => {
  const section = ctx.params.section as keyof typeof settingsSchema.shape;
  const schema = settingsSchema.shape[section];
  if (!schema) throw new AppError("not_found", 404);
  const value = schema.parse(ctx.body);
  const before = (await getSettings())[section];
  await prisma.setting.upsert({ where: { key: section }, create: { key: section, value: value as Prisma.InputJsonValue, updatedById: ctx.user.id }, update: { value: value as Prisma.InputJsonValue, updatedById: ctx.user.id } });
  invalidateSettingsCache();
  const d = diff(before as Record<string, unknown>, value as Record<string, unknown>);
  await audit({ userId: ctx.user.id, action: "SETTINGS_CHANGE", entityType: "Setting", entityId: section, before: d.before, after: d.after, ip: ctx.ip });
  return value;
});
