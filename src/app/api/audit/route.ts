import { Prisma } from "@prisma/client";
import { api, paging, paged, dateRange } from "@/server/http";
import { prisma } from "@/lib/db";
import { exportResponse } from "@/server/export";
import { audit } from "@/server/audit";
import type { Locale } from "@/i18n";

export const GET = api({ perm: "audit.view" }, async (ctx) => {
  const p = paging(ctx.query, ["createdAt"], "createdAt");
  const where: Prisma.AuditLogWhereInput = {};
  const r = dateRange(ctx.query);
  if (r) where.createdAt = r;
  if (ctx.query.get("userId")) where.userId = ctx.query.get("userId")!;
  if (ctx.query.get("action")) where.action = { contains: ctx.query.get("action")!.toUpperCase() };
  if (ctx.query.get("entityType")) where.entityType = ctx.query.get("entityType")!;
  if (ctx.query.get("entityId")) where.entityId = ctx.query.get("entityId")!;
  const q = ctx.query.get("q")?.trim();
  if (q) where.OR = [{ description: { contains: q, mode: "insensitive" } }, { entityId: q }];
  const include = { user: { select: { displayName: true, username: true } } } as const;
  const format = ctx.query.get("format");
  if (format === "csv" || format === "xlsx") {
    ctx.require("audit.export");
    const all = await prisma.auditLog.findMany({ where, include, orderBy: { createdAt: "desc" }, take: 50000 });
    await audit({ userId: ctx.user.id, action: "AUDIT_EXPORT", entityType: "AuditLog", metadata: { rows: all.length } });
    return exportResponse([{ key: "createdAt", label: "col.date", type: "datetime" }, { key: "user", label: "col.user" }, { key: "action", label: "col.action" }, { key: "entityType", label: "col.entity" }, { key: "entityId", label: "col.entity_id" }, { key: "description", label: "col.description" }, { key: "ip", label: "col.ip" }], all.map((a) => ({ ...a, createdAt: a.createdAt.toISOString(), user: a.user?.displayName ?? "" })), format, "audit-log", ctx.user.locale as Locale);
  }
  const [rows, total, entityTypes] = await Promise.all([
    prisma.auditLog.findMany({ where, include, orderBy: { createdAt: "desc" }, skip: p.skip, take: p.take }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, where: { entityType: { not: null } } }),
  ]);
  return { ...paged(rows, total, p), entityTypes: entityTypes.map((e) => e.entityType) };
});
