import { api } from "@/server/http";
import { prisma } from "@/lib/db";

export const GET = api({}, async (ctx) => ({ unread: await prisma.notification.count({ where: { userId: ctx.user.id, readAt: null } }) }));
