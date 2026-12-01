import { api } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({ perm: ["attendance.approve", "attendance.edit"] }, async (ctx) => {
  const status = (ctx.query.get("status") ?? "PENDING") as "PENDING" | "APPROVED" | "REJECTED";
  const rows = await prisma.attendanceCorrection.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: 200, include: { attendance: { include: { employee: { select: { fullName: true } } } } } });
  const ids = [...new Set(rows.flatMap((r) => [r.requestedById, r.approvedById]).filter(Boolean) as string[])];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
  return rows.map((r) => ({ ...r, requestedBy: users.get(r.requestedById), approvedBy: r.approvedById ? users.get(r.approvedById) : null }));
});
